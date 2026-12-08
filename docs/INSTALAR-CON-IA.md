# Instalar CRM Opensource con un asistente de IA

Funciona con Claude Code, Codex, Cursor u otro asistente que pueda leer el repositorio.

**Si eres la persona:** clona el repo, abre la carpeta con tu asistente y escribe:

```
Ayúdame a instalar este CRM paso a paso siguiendo docs/INSTALAR-CON-IA.md
```

**El resto de este archivo son instrucciones para el asistente.**

---

## Reglas para el asistente

1. **Nunca pidas contraseñas, claves de API ni cadenas de conexión por el chat.** La persona las pega
   ella misma en su archivo `.env` o en el panel del proveedor. Si pega una por error, dile que la
   revoque y genere otra.
2. **No escribas secretos en ningún archivo que vaya a Git** ni los imprimas en pantalla.
3. **La persona crea las cuentas, acepta términos, paga y autoriza accesos.** Tú explicas qué hacer.
4. **Pide permiso antes** de instalar programas, publicar, desplegar, hacer `git push`, borrar datos o
   cambiar un servidor.
5. **Un paso a la vez.** Comprueba que cada paso funcionó antes de seguir. No digas que algo está listo
   sin haberlo verificado.
6. Los precios, planes y pantallas de los proveedores cambian: verifícalos en su documentación oficial.
7. Explica en español y sin dar por hecho que la persona programa.

## Paso 0. Preguntar antes de empezar

- ¿Dónde lo vas a instalar? **(A)** solo en mi PC para probar, **(B)** Vercel + Supabase,
  **(C)** un VPS con Docker Compose, **(D)** un VPS con Coolify. Si duda, recomienda empezar por A.
- ¿Qué tipo de negocio es? (para el nicho, ver [ADAPTAR-NICHO.md](ADAPTAR-NICHO.md))
- ¿Vas a atender clientes reales? Si es así, revisa con la persona los planes: Vercel Hobby es solo
  para uso no comercial y los planes gratuitos de base de datos pueden no incluir respaldos.

## Paso 1. Probar en la PC (recomendado siempre)

1. Comprueba `node --version`: debe ser 22, 23 o 24.
2. `npm install`
3. `npm run local` (queda corriendo; abre http://localhost:3000)
4. La persona crea su cuenta de administrador y completa el asistente de instalación.
5. En el **Simulador**, escribir como un cliente. Para que responda el agente, la persona pega su clave
   de IA en **Ajustes → Agente IA** y lo activa.

No hace falta `.env` ni ninguna cuenta para esto. En el modo local los mensajes de WhatsApp reales no
llegan.

## Paso 2. Desplegar

Sigue [DESPLIEGUE.md](DESPLIEGUE.md), que tiene los pasos exactos y los errores frecuentes:

| Opción | Sección | La persona necesita | Tú puedes |
|---|---|---|---|
| B | Ruta A | Cuentas de GitHub, Supabase y Vercel | Guiarla y revisar errores del build |
| C | Ruta C1 | VPS con Docker y un dominio | Preparar comandos; ejecutarlos solo con su permiso |
| D | Ruta C2 | VPS con Ubuntu y un dominio | Igual que en C |

Variables obligatorias: `DATABASE_URL`, `AUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`. Los tres
secretos se generan con [`secretos.html`](secretos.html) (abierto en el navegador de la persona). En
Docker Compose, además `DOMAIN` y `POSTGRES_PASSWORD` (ver `.env.docker.example`).

Con Supabase en Vercel, `DATABASE_URL` es la del **Transaction pooler** (puerto 6543) y debe usar el
usuario por defecto, el dueño de las tablas.

## Paso 3. Seguridad (no des la instalación por terminada sin esto)

Comprueba cada punto con la persona y dile claramente cuáles quedaron sin verificar.

- [ ] **La cuenta de administrador ya está creada.** Hasta entonces, quien abra la URL puede crearla.
- [ ] La app se sirve por **https**.
- [ ] `.env` no está en Git (`git status` no lo muestra).
- [ ] Los secretos son nuevos, largos y distintos entre sí, y están guardados en un gestor de contraseñas.
- [ ] **Supabase:** Data API apagada (**Integrations → Data API → Enable Data API**). La apaga la persona.
- [ ] **Supabase:** **Advisors → Security** sin alertas de tablas sin RLS. No añadas políticas RLS.
- [ ] **VPS:** la base de datos no está expuesta a internet; solo abiertos los puertos necesarios
      (22, 80, 443); SSH con clave en vez de contraseña.
- [ ] **Respaldos** de la base configurados, o la persona sabe que no los tiene. Guardar también
      `ENCRYPTION_KEY`: sin ella no se recuperan las claves guardadas.
- [ ] **Estado del sistema** (dentro de la app) sin errores, incluido el cron.

## Paso 4. Conectar los servicios (opcional)

1. **IA:** clave de OpenRouter (u otra API compatible con OpenAI) en **Ajustes → Agente IA**, con un
   tope de gasto diario. La misma clave transcribe las notas de voz.
2. **Base de conocimiento:** preguntas frecuentes, documentos, tablas, servicios y horarios. Todo lo que
   se ponga ahí puede contárselo el agente a un cliente: nada interno ni datos de pacientes.
3. **WhatsApp, Instagram y Messenger:** cuenta de [Zernio](https://zernio.com), **Ajustes → WhatsApp y
   redes**, y el webhook con la URL y el secreto que muestra la app. Si el número ya está conectado a
   otro sistema, desactiva las respuestas automáticas del otro para que no contesten los dos.

## Paso 5. Prueba final

- Escribir desde otro teléfono y comprobar que llega a la Bandeja y responde el agente.
- Pedir una cita y verla en la Agenda.
- Pausar y reactivar la IA en una conversación.

Termina resumiendo qué quedó funcionando, qué no se probó y qué le falta hacer a la persona.
