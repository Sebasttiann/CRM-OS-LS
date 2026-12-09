# CRM Opensource

CRM de código abierto con **agenda y agente de IA** que atiende por WhatsApp, Instagram y Messenger.
Pensado para **cualquier negocio de servicios que atienda con cita** y adaptable a tu rubro sin
programar. Una instalación = un negocio. Tú lo instalas y los datos quedan en tu base.

Clínicas dentales · estudios jurídicos · estética y peluquerías · psicología y nutrición ·
veterinarias · talleres · academias · consultorías · inmobiliarias · y otros.

## Qué incluye

- **Bandeja** de WhatsApp, Instagram y Messenger (vía [Zernio](https://zernio.com)) con filtros por
  canal, emojis, adjuntos, notas de voz, aviso de la ventana de 24 h y plantillas de WhatsApp.
- **Agente de IA** que responde, entiende notas de voz, ofrece horarios reales, agenda, cancela y
  deriva a una persona. Solo reserva horarios que ofreció el sistema, y la confirmación la escribe el
  sistema, no la IA.
- **Base de conocimiento:** preguntas frecuentes, documentos (PDF, Word, TXT), tablas (Excel, CSV),
  servicios, horarios y bloqueos.
- **Agenda** semanal, **contactos** con campos de tu rubro, **pipeline** y **recordatorios**.
- **Simulador** para probar todo sin conectar ningún canal.
- **Adaptable a tu nicho:** paquetes incluidos (dental, abogados, general), generador con IA, o el
  tuyo. Ver [Adaptar a tu negocio](docs/ADAPTAR-NICHO.md).
- Tu logo y color de marca, modo claro y oscuro, y uso desde el celular.

## Instalarlo con ayuda de una IA

Con Claude Code, Codex, Cursor u otro asistente:

```bash
git clone https://github.com/Sebasttiann/CRM-OS-LS.git
cd CRM-OS-LS
```

Abre la carpeta con tu asistente y escribe:

> Ayúdame a instalar este CRM paso a paso siguiendo docs/INSTALAR-CON-IA.md

El asistente te preguntará dónde instalarlo (tu PC, Vercel + Supabase o un VPS) y revisará contigo la
seguridad. **No le pegues claves ni contraseñas en el chat:** van en tu archivo `.env` o en el panel
del proveedor.

## Probarlo en tu PC (sin cuentas, sin Docker)

Necesitas [Node.js](https://nodejs.org) 22, 23 o 24.

```bash
npm install
npm run local
```

Abre http://localhost:3000, crea tu cuenta de administrador y completa el asistente (nombre, zona
horaria y nicho). Incluye datos de demostración. La base es un Postgres embebido en `~/.crm-light/db`.

| Comando | Qué hace |
|---|---|
| `npm run local -- --sin-datos` | Sin datos de demostración |
| `npm run local -- --puerto 3001` | Otro puerto |
| `npm run local -- --reset` | **Borra la base local** y empieza de cero |
| `npm run local -- --limpiar` | Borra la caché si la página se recarga en bucle |
| `npm run admin:reset-password` | Contraseña temporal si la olvidaste |
| `npm test` | Pruebas |

## Desplegarlo

[![Desplegar en Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FSebasttiann%2FCRM-OS-LS&env=DATABASE_URL,AUTH_SECRET,ENCRYPTION_KEY,CRON_SECRET&envDescription=DATABASE_URL%3A%20cadena%20del%20Transaction%20pooler%20de%20Supabase%20(puerto%206543).%20Los%203%20secretos%3A%20genera%20cada%20uno%20con%20docs%2Fsecretos.html.&envLink=https%3A%2F%2Fgithub.com%2FSebasttiann%2FCRM-OS-LS%2Fblob%2Fmain%2Fdocs%2FDESPLIEGUE.md&project-name=crm-opensource&repository-name=crm-opensource)

| Ruta | Cómo | Cron de recordatorios |
|---|---|---|
| Vercel + Supabase | Botón de arriba; las tablas se crean solas al compilar | SQL que te da la app |
| VPS con Docker | `docker compose up -d` (app, Postgres y HTTPS) | Incluido |
| VPS con Coolify | Desde GitHub con el `Dockerfile` | Incluido |

Guía paso a paso y errores frecuentes: **[docs/DESPLIEGUE.md](docs/DESPLIEGUE.md)**.

¿Olvidaste la contraseña? No necesitas correo: sigue
[Olvidé mi contraseña](docs/DESPLIEGUE.md#olvidé-mi-contraseña).

## Seguridad: antes de usarlo con clientes

1. **Crea la cuenta de administrador en cuanto despliegues.** La primera cuenta es la del administrador.
2. Genera secretos propios con [docs/secretos.html](docs/secretos.html). Nunca subas tu `.env`.
3. **Supabase:** apaga la Data API (**Integrations → Data API**). Las tablas traen además RLS activado.
4. **VPS:** no expongas la base de datos a internet y entra por SSH con clave.
5. **Configura respaldos** y guarda `ENCRYPTION_KEY` en un lugar seguro.
6. En la Base de conocimiento no pongas nada que no se le pueda contar a un cliente.

Lista completa en [docs/INSTALAR-CON-IA.md](docs/INSTALAR-CON-IA.md#paso-3-seguridad-no-des-la-instalación-por-terminada-sin-esto).

## Qué necesitas pagar

El código es gratis. Los servicios que conectes pueden no serlo: la IA (por uso), Zernio, los mensajes
de WhatsApp que cobra Meta, el alojamiento y la base de datos. Revisa los precios vigentes. El plan
gratuito de Vercel es solo para uso no comercial.

## Límites actuales

- **Un solo usuario** (el administrador): todavía no se puede invitar a más personal.
- Los archivos que llegan por chat **no se guardan**: WhatsApp los borra pasados unos días.
- Se envían archivos de hasta 4 MB.
- Plantillas y notas de voz grabadas desde el panel, solo en WhatsApp.
- No incluye pagos, facturación, inventario ni varias sucursales.
- Es un proyecto nuevo: la integración con Zernio sigue en pruebas con cuentas reales. Prueba cada
  canal antes de depender de él. No ha pasado una auditoría de seguridad externa.

## Tecnología

Next.js, TypeScript, Postgres (Drizzle), better-auth y cualquier API de IA compatible con OpenAI
(OpenRouter por defecto). Diseño técnico en [docs/ESPECIFICACION.md](docs/ESPECIFICACION.md).

## Licencia y responsabilidad

[MIT](LICENSE): puedes usarlo, modificarlo y venderlo, sin garantías. Si lo usas con datos de
pacientes o clientes, eres responsable de tu instalación, tus credenciales, el cumplimiento de las
leyes de datos de tu país y lo que el agente responda.
