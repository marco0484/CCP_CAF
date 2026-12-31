/*
import { createClient } from "@supabase/supabase-js";

export default async function handler(req, res) {
    if (req.method !== "POST") {
        return res.status(405).json({
            error: "Método no permitido"
        });
    }

    try {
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

        const telefono =
            String(req.body?.telefono || "")
                .replace(/\D/g, "");

        const key =
            String(req.body?.key || "")
                .trim();

        if (!telefono || !key) {
            return res.status(400).json({
                error: "Ingresa teléfono y contraseña"
            });
        }

        if (telefono.length !== 10) {
            return res.status(400).json({
                error: "El teléfono debe tener 10 dígitos"
            });
        }

        const { data: usuario, error } =
            await supabaseAdmin
                .from("ccp_clientes")
                .select("id,nombre,telefono,rol,activo,key")
                .eq("telefono", telefono)
                .eq("activo", true)
                .maybeSingle();

        if (error) {
            console.error("Error Supabase:", error);

            return res.status(500).json({
                error: "Error consultando el usuario"
            });
        }

        if (!usuario || usuario.key !== key) {
            return res.status(401).json({
                error: "Teléfono o contraseña incorrectos"
            });
        }

        return res.status(200).json({
            usuario: {
                id: usuario.id,
                nombre: usuario.nombre,
                telefono: usuario.telefono,
                rol: Number(usuario.rol)
            }
        });

    } catch (error) {
        console.error("Error en login:", error);

        return res.status(500).json({
            error: "Error interno del servidor"
        });
    }
}
*/

import { createClient } from "@supabase/supabase-js";
import bcrypt from "bcryptjs";
import { createHmac } from "node:crypto";

export default async function handler(req, res) {
    if (req.method !== "POST") {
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

        const telefono = String(req.body?.telefono || "")
            .replace(/\D/g, "");

        const password = String(req.body?.key ?? "");

        // Validaciones
        if (!telefono || !password) {
            return res.status(400).json({
                error: "Ingresa teléfono y contraseña"
            });
        }

        if (telefono.length !== 10) {
            return res.status(400).json({
                error: "El teléfono debe tener 10 dígitos"
            });
        }

        if (password.length > 128) {
            return res.status(400).json({
                error: "Contraseña no válida"
            });
        }

        // Buscar usuario activo
        const { data: usuario, error } = await supabaseAdmin
            .from("ccp_clientes")
            .select("id,nombre,telefono,rol,activo,password_hash")
            .eq("telefono", telefono)
            .eq("activo", true)
            .maybeSingle();

        if (error) {
            console.error("Error Supabase:", error);

            return res.status(500).json({
                error: "Error consultando el usuario"
            });
        }

        if (!usuario || !usuario.password_hash) {
            return res.status(401).json({
                error: "Teléfono o contraseña incorrectos"
            });
        }

        // Validar contraseña bcrypt
        const passwordValida = await bcrypt.compare(
            password,
            usuario.password_hash
        );

        if (!passwordValida) {
            return res.status(401).json({
                error: "Teléfono o contraseña incorrectos"
            });
        }

        // Crear sesión firmada de 8 horas
        const ahora = Math.floor(Date.now() / 1000);

        const payload = Buffer.from(JSON.stringify({
            sub: String(usuario.id),
            iat: ahora,
            exp: ahora + (8 * 60 * 60)
        })).toString("base64url");

        const signature = createHmac("sha256", secret)
            .update(payload)
            .digest("base64url");

        const token = `${payload}.${signature}`;

        // Cookie de sesión
        res.setHeader(
            "Set-Cookie",
            `ccp_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=28800`
        );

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
        console.error("Error en login:", error);

        return res.status(500).json({
            error: "Error interno del servidor"
        });
    }
}
