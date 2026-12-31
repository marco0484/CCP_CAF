
import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "node:crypto";

export default async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");

    if (req.method !== "GET") {
        return res.status(405).json({
            error: "Método no permitido"
        });
    }

    try {
        const secret = process.env.CCP_SESSION_SECRET;

        if (!secret) {
            console.error("Falta CCP_SESSION_SECRET");

            return res.status(500).json({
                error: "Configuración de sesión incompleta"
            });
        }

        // Obtener cookie
        const cookies = Object.fromEntries(
            (req.headers.cookie || "")
                .split(";")
                .map(cookie => cookie.trim())
                .filter(Boolean)
                .map(cookie => {
                    const index = cookie.indexOf("=");
                    return [
                        cookie.substring(0, index),
                        cookie.substring(index + 1)
                    ];
                })
        );

        const token = cookies.ccp_session;

        if (!token) {
            return res.status(401).json({
                error: "Sesión no encontrada"
            });
        }

        // Separar payload y firma
        const partes = token.split(".");

        if (partes.length !== 2) {
            return res.status(401).json({
                error: "Sesión inválida"
            });
        }

        const [payload, signature] = partes;

        // Verificar firma HMAC
        const firmaEsperada = createHmac("sha256", secret)
            .update(payload)
            .digest("base64url");

        const firmaRecibidaBuffer = Buffer.from(signature);
        const firmaEsperadaBuffer = Buffer.from(firmaEsperada);

        if (
            firmaRecibidaBuffer.length !== firmaEsperadaBuffer.length ||
            !timingSafeEqual(
                firmaRecibidaBuffer,
                firmaEsperadaBuffer
            )
        ) {
            return res.status(401).json({
                error: "Firma de sesión inválida"
            });
        }

        // Decodificar sesión
        let sesion;

        try {
            sesion = JSON.parse(
                Buffer.from(payload, "base64url").toString("utf8")
            );
        } catch {
            return res.status(401).json({
                error: "Sesión inválida"
            });
        }

        const ahora = Math.floor(Date.now() / 1000);

        if (
            !sesion.sub ||
            !Number.isSafeInteger(sesion.iat) ||
            !Number.isSafeInteger(sesion.exp) ||
            sesion.iat > ahora + 60 ||
            sesion.exp <= ahora ||
            sesion.exp <= sesion.iat ||
            sesion.exp - sesion.iat > 28800
        ) {
            return res.status(401).json({
                error: "Sesión expirada o inválida"
            });
        }

        // Consultar usuario directamente en Supabase
        const supabaseAdmin = createClient(
            process.env.SUPABASE_URL,
            process.env.SUPABASE_SECRET_KEY,
            {
                auth: {
                    persistSession: false,
                    autoRefreshToken: false
                }
            }
        );

        const { data: usuario, error } = await supabaseAdmin
            .from("ccp_clientes")
            .select("id,nombre,telefono,rol,activo")
            .eq("id", sesion.sub)
            .eq("activo", true)
            .maybeSingle();

        if (error) {
            console.error("Error Supabase:", error);

            return res.status(500).json({
                error: "Error verificando usuario"
            });
        }

        if (!usuario) {
            return res.status(401).json({
                error: "Usuario no autorizado"
            });
        }

        return res.status(200).json({
            ok: true,
            usuario: {
                id: usuario.id,
                nombre: usuario.nombre,
                telefono: usuario.telefono,
                rol: Number(usuario.rol || 0)
            }
        });

    } catch (error) {
        console.error("Error verificando sesión:", error);

        return res.status(500).json({
            error: "Error interno del servidor"
        });
    }
}
