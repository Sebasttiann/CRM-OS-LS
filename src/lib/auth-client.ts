"use client";
/**
 * Cliente de better-auth para el navegador. El inicio y cierre de sesión pasan por la API
 * HTTP (/api/auth/*) porque ahí vive la limitación de intentos contra fuerza bruta.
 */
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();
