# Desplegar CRM Opensource

Si nunca desplegaste nada, usa la **Ruta A**. La Ruta B (probar en tu PC con `npm run local` o con
Claude Code) está en el [README](../README.md).

| Ruta | Para quién | Qué necesitas | Cron de recordatorios |
|---|---|---|---|
| **A. Vercel + Supabase** | Cualquiera, solo con el navegador | Cuentas gratuitas de GitHub, Vercel y Supabase | `pg_cron` de Supabase (SQL que te da la app) |
| **C1. Docker Compose en un VPS** | Quien ya administra un servidor | Un VPS (Contabo u otro) con Docker y un dominio | Incluido: la app lo hace sola |
| **C2. Coolify en un VPS** | Quien quiere un panel tipo Vercel en su propio servidor | Un VPS (Contabo u otro) con Ubuntu y un dominio; la guía instala Coolify | Incluido: la app lo hace sola |

### ¿Cuál elijo?

| Tu situación | Ruta |
|---|---|
| No tengo servidor y no quiero pagar por ahora | **A** (Vercel + Supabase, con los planes gratuitos) |
| Quiero probarlo o usarlo yo solo, sin clientes | **A** |
| Voy a atender clientes reales y quiero costo fijo y control de mis datos | **C1 o C2** en cualquier VPS |
| Quiero algo parecido a Vercel pero en mi propio servidor | **C2** (Coolify) |

La app **no depende** de ningún proveedor: solo necesita un Postgres (`DATABASE_URL`). Puedes empezar en
la Ruta A y mudarte después a un VPS con un respaldo de la base (`pg_dump`) sin cambiar el código.

Límites de la Ruta A gratuita, para decidir con la información completa: Vercel Hobby es solo para
**uso no comercial**, y los proyectos gratuitos de Supabase **se pausan** tras un tiempo sin uso y no
incluyen recuperación a un punto en el tiempo. Verifica los planes vigentes en sus webs.

En todos los casos la app necesita estas variables de entorno:

| Variable | Qué es | Obligatoria |
|---|---|---|
| `DATABASE_URL` | Cadena de conexión de Postgres | Sí |
| `AUTH_SECRET` | Firma las sesiones | Sí |
| `ENCRYPTION_KEY` | Cifra las claves de IA y WhatsApp guardadas | Sí |
| `CRON_SECRET` | Protege `/api/cron/tick` | Sí |
| `APP_URL` | URL pública, sin barra final (`https://mi-crm.vercel.app`) | En Vercel se detecta sola; en las demás rutas, sí |
| `LLM_API_KEY`, `LLM_BASE_URL` | Clave de IA | No: se puede pegar en Ajustes → Agente IA |
| `RECOVERY_CODE` | Código temporal si [olvidaste la contraseña](#olvidé-mi-contraseña) | No: normalmente no se pone |

Los tres secretos se generan con **[`docs/secretos.html`](secretos.html)**: funciona sin internet y
nada se envía a ningún servidor. GitHub muestra su código en lugar de la página, así que ábrelo de una
de estas formas:
- En GitHub, pulsa **Download raw file** y abre el archivo descargado con doble clic.
- Si el repositorio tiene GitHub Pages activado desde la carpeta `docs/`, en `https://TU-USUARIO.github.io/TU-REPO/secretos.html`.
- En tu PC, con `npm run local`, en http://localhost:3000/secretos.html.

En un servidor también sirve `openssl rand -hex 32`.

> **Nunca** pegues los secretos en un chat ni en GitHub. Si los mostraste, genera otros.

---

## Ruta A — Vercel + Supabase (~25 min, solo navegador)

### 1. Tu copia del código
En GitHub, con **tu** cuenta, abre este repositorio y pulsa **Use this template → Create a new repository**. Puede ser privado. El repositorio original es solo la plantilla: despliegas siempre desde **tu copia**.

### 2. La base de datos (Supabase)
1. En [supabase.com](https://supabase.com) crea un proyecto. Elige la región más cercana a tus clientes y guarda la contraseña de la base.
2. Pulsa **Connect** (arriba) → pestaña **Transaction pooler** y copia la cadena. Empieza por
   `postgresql://postgres.xxxx:[YOUR-PASSWORD]@aws-…pooler.supabase.com:6543/postgres`.
3. Reemplaza `[YOUR-PASSWORD]` por tu contraseña.

> Usa **siempre** la del *pooler* (puerto **6543**), no la conexión directa (5432). En Vercel la
> directa falla. Es el error más común.

### 3. Los secretos
Abre `docs/secretos.html` y deja la pestaña abierta.

### 4. Vercel
1. En [vercel.com](https://vercel.com) → **Add New → Project** → importa tu repositorio.
2. En **Environment Variables** agrega `DATABASE_URL` (paso 2) y `AUTH_SECRET`, `ENCRYPTION_KEY` y `CRON_SECRET` (paso 3).
   **Guarda antes una copia de los tres secretos** (gestor de contraseñas o notas seguras): si Vercel
   los marca como *Sensitive* ya no se pueden volver a leer, y el `CRON_SECRET` lo necesitas en el paso 7.
3. **Deploy.** El build aplica solo las migraciones (crea las tablas) antes de compilar.

Debes ver el build en verde y una URL como `https://tu-proyecto.vercel.app`.

> Si el build falla en "Aplicando migraciones", revisa `DATABASE_URL` (ver errores 1 y 3).
> **Respaldo:** en Supabase → **SQL Editor → New query**, pega todo
> [`supabase/setup.sql`](../supabase/setup.sql) y pulsa **Run**. Después vuelve a desplegar.

### 5. Instalar
Abre tu URL. Te lleva a `/setup`:
1. Crea la cuenta de administrador **enseguida** (la primera cuenta es la del administrador). Después el registro se cierra solo.
2. Completa el asistente: nombre del negocio, **zona horaria** y nicho.

### 6. El agente
En **Ajustes → Agente IA** elige el proveedor (por ejemplo [OpenRouter](https://openrouter.ai), con un crédito pequeño), pega tu clave, pulsa **Ver modelos disponibles**, elige uno y **Guardar**: el CRM prueba el modelo al guardar. Activa el agente.

Prueba en el **Simulador**: escribe "quiero una cita". El agente debe ofrecer horarios, esperar a que elijas y agendar.

### 7. El cron (recordatorios)
Vercel en su plan gratuito solo permite cron diarios, así que el minuto a minuto lo hace Supabase:
1. En la app abre **Estado del sistema**. Al final aparece **Programar el cron en Supabase** → **Copiar SQL de pg_cron**.
2. Supabase → **SQL Editor → New query** → pega el SQL.
3. Reemplaza `PEGA_AQUI_TU_CRON_SECRET` por tu `CRON_SECRET` → **Run**.
4. En un minuto, "Cron (recordatorios)" se pone en verde en Estado del sistema.

### 8. WhatsApp (opcional)
**Ajustes → WhatsApp**: pega la clave de Zernio y configura el webhook con la URL que muestra la app.

> **Vercel Hobby (gratis) es solo para uso no comercial.** Si atiendes clientes reales necesitas un
> plan de pago de Vercel, o usa la Ruta C.

### Mi dominio propio
En Vercel → **Settings → Domains** agrega tu dominio. Luego define `APP_URL=https://tu-dominio.com`
en las variables de entorno y vuelve a desplegar. Actualiza también la URL del webhook en Zernio y
el SQL de `pg_cron`, que puedes volver a ejecutar sin problema.

---

## Ruta C1 — Docker Compose en un VPS

Incluye la app, Postgres y Caddy (HTTPS automático). El cron corre dentro de la app.

```bash
git clone https://github.com/TU-USUARIO/TU-REPO.git crm && cd crm
cp .env.docker.example .env
nano .env            # DOMAIN, POSTGRES_PASSWORD y los 3 secretos
docker compose up -d --build
docker compose logs -f app   # debe decir "Migraciones al día" y "Ready"
```

Antes, apunta tu dominio (registro **A**) a la IP del servidor y abre los puertos 80 y 443.
Después abre `https://TU-DOMINIO/setup`.

En un VPS de Contabo (o similar) con Ubuntu limpio, instala Docker primero con el método oficial
([docs.docker.com/engine/install/ubuntu](https://docs.docker.com/engine/install/ubuntu/)). Usa un plan
de 4 GB de RAM o más (o agrega swap, como en la Ruta C2) porque compilar la app necesita memoria.

**Actualizar:** `git pull && docker compose up -d --build`. Las migraciones nuevas se aplican al arrancar.

**Respaldo de la base:**
```bash
docker compose exec db pg_dump -U crm crm > respaldo-$(date +%F).sql
```
Programa este comando a diario (cron del sistema) y guarda los archivos fuera del servidor.

¿Ya tienes Postgres o prefieres Supabase? Usa solo el `Dockerfile`:
```bash
docker build -t crm-opensource .
docker run -d -p 3000:3000 --env-file .env --name crm crm-opensource
```
En ese caso el `.env` lleva `DATABASE_URL` y `APP_URL` en lugar de `DOMAIN` y `POSTGRES_PASSWORD`.

**Sin Docker:** con Node 22, ejecuta `npm ci && npm run build && npm run serve` con las variables
definidas. `serve` aplica migraciones, arranca la app en `PORT` (3000) y llama al cron cada minuto.

---

## Ruta C2 — Coolify en un VPS (por ejemplo, Contabo)

Coolify es un panel que se instala en tu propio servidor y hace de "Vercel casero": despliega desde
GitHub, saca el certificado HTTPS solo y administra la base de datos. Sirve cualquier VPS con Ubuntu
(Contabo, Hetzner, DigitalOcean, OVH…). Si ya tienes Coolify, salta al paso 4.

### 1. El servidor
- **Sistema:** Ubuntu LTS (22.04 o 24.04) limpio, sin nada más instalado.
- **Memoria:** Coolify recomienda como mínimo 2 CPU, 2 GB de RAM y 30 GB de disco, pero compilar
  Next.js necesita memoria. **Elige 4 GB de RAM o más**, o agrega espacio de intercambio (swap):
  ```bash
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  ```
- Verifica en la web del proveedor los planes y precios vigentes: cambian.
- **Dominio:** crea un registro **A** que apunte a la IP del VPS, tanto para la app (`crm.tudominio.com`)
  como, si quieres, para el panel de Coolify (`coolify.tudominio.com`). Espera unos minutos a que propague.
- **Puertos abiertos:** 22 (SSH), 80, 443 y 8000 (panel de Coolify, hasta que le pongas dominio).
  Si tu proveedor tiene firewall en su panel (Contabo lo tiene) o usas `ufw`, ábrelos ahí.

### 2. Instalar Coolify
Conéctate por SSH como `root` (`ssh root@IP-DEL-VPS`) y ejecuta el instalador oficial. Comprueba el
comando vigente en [coolify.io/docs](https://coolify.io/docs/get-started/installation), porque puede cambiar:

```bash
curl -fsSL https://cdn.coollabs.io/coolify/install.sh | bash
```

Tarda unos minutos. Al terminar muestra una dirección `http://IP:8000`: ábrela **enseguida** y crea la
cuenta de administrador de Coolify (la primera persona en entrar queda como dueña del panel).
Elige "Localhost" como servidor cuando te lo pida.

*(Opcional)* En **Settings** pon el dominio del panel (`https://coolify.tudominio.com`): Coolify
saca su certificado y ya no necesitas el puerto 8000 abierto.

### 3. Conectar GitHub
- Repositorio **público**: no hace falta nada, usas su URL.
- Repositorio **privado**: en **Sources → + Add → GitHub App** sigue el asistente de Coolify, o usa una
  *deploy key* (Keys & Tokens → Private Keys) y agrégala en el repositorio (Settings → Deploy keys).

### 4. La base de datos
1. **Projects → New Project**, y dentro **+ New → Database → PostgreSQL** (versión 15 o superior).
2. Despliégala (**Start**) y copia la **Postgres URL (internal)**. Sirve como `DATABASE_URL`.

### 5. La aplicación
1. En el mismo proyecto: **+ New → Application** y elige tu repositorio (rama `main`).
2. **Build Pack: Dockerfile.** Puerto expuesto: `3000`.
3. En **Domains** escribe `https://crm.tudominio.com`. Coolify obtiene el certificado solo.
4. En **Environment Variables** agrega:

   | Variable | Valor |
   |---|---|
   | `DATABASE_URL` | La URL interna del paso 4 |
   | `APP_URL` | `https://crm.tudominio.com` (igual que el dominio, sin barra final) |
   | `AUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET` | Los de `docs/secretos.html` |

5. **Deploy.** La primera vez compila la imagen (varios minutos). En **Logs** debe aparecer
   "Migraciones al día" y "Ready". El *healthcheck* usa `/api/health`.
6. Abre `https://crm.tudominio.com/setup`: crea el administrador y completa el asistente.

El cron ya corre dentro del contenedor: no configures nada más. Revisa **Estado del sistema** para confirmar el latido.

### 6. Que se actualice solo y respaldos
- **Actualizaciones:** en la aplicación activa **Automatic Deployment** (Coolify configura el webhook de
  GitHub): cada `git push` a `main` despliega la versión nueva y aplica las migraciones al arrancar.
- **Respaldos:** en la base de datos → **Backups**, programa uno diario. Por defecto se guardan **en el
  mismo servidor**: si el VPS se pierde, se pierden también. Configura un destino S3 (Backblaze B2,
  Cloudflare R2, etc.) en **Storages** para tener copia fuera.
- Mantén el sistema al día: `apt update && apt upgrade` de vez en cuando, y reinicia si lo pide.

> **Seguridad del servidor:** entra por SSH con clave, no con contraseña; no dejes abierta la base de
> datos a internet (en Coolify queda solo en la red interna, no marques "Make it publicly available")
> y no abras puertos que no necesites.

---

## Errores frecuentes

| # | Síntoma | Causa y solución |
|---|---|---|
| 1 | El build de Vercel falla en "Aplicando migraciones" con *timeout* o *ENOTFOUND* | `DATABASE_URL` mal copiada o es la conexión directa. Usa la del **Transaction pooler** (puerto 6543) y reemplaza `[YOUR-PASSWORD]`. Si la contraseña tiene símbolos (`@`, `#`, `/`), cámbiala en Supabase por una solo de letras y números. |
| 2 | "Falta DATABASE_URL" en el build | No agregaste la variable o no aplica al entorno *Production*. Agrégala y vuelve a desplegar. |
| 3 | Todo funcionaba y ahora "no se pudo conectar a la base" | El proyecto gratuito de Supabase **se pausa** tras una semana sin uso. Reanúdalo desde su panel. |
| 4 | Faltan variables o algo está en rojo | Abre **Estado del sistema**: lista lo que falta y cómo arreglarlo. |
| 5 | El inicio de sesión o el `/setup` fallan con *Invalid origin* | La dirección de la barra del navegador no es la que la app considera suya. En Vercel, abre la dirección principal del proyecto (la de *Production*) y, si sigue igual, agrega `APP_URL=https://tu-direccion` en Environment Variables y redespliega. Si tienes dominio propio, `APP_URL` debe ser ese dominio. |
| 6 | La IA responde 401 o 402 | Clave inválida, sin saldo o de **otro proveedor** que el elegido (por ejemplo, una clave de OpenAI con OpenRouter seleccionado). Revisa Ajustes → Agente IA → Probar conexión. |
| 6b | La IA responde 400 "invalid model" | El ID del modelo no es exacto. Usa **Ver modelos disponibles**: con OpenAI directo va sin prefijo (`gpt-4o-mini`); con OpenRouter, con prefijo (`openai/gpt-4o-mini`). |
| 6c | "…respondió, pero no usó la herramienta de prueba" | Ese modelo no sabe usar herramientas y el agente no podría agendar. Elige otro. |
| 6d | Un campo o pantalla nueva no aparece después de actualizar | Estás en una dirección vieja de un despliegue concreto. Abre la dirección de *Production* del proyecto (o tu dominio). |
| 7 | El agente "no contesta" | Está desactivado, pausado en esa conversación o superó el tope diario de gasto (Ajustes → Agente IA). |
| 8 | El webhook de WhatsApp no verifica | URL o secreto mal copiados en Zernio. Cópialos de nuevo desde Ajustes → WhatsApp. |
| 9 | WhatsApp no deja responder | Pasaron más de 24 h desde el último mensaje del cliente. Solo se permiten plantillas aprobadas. |
| 10 | Las citas salen a la hora equivocada | Zona horaria del negocio mal elegida. Corrígela en Ajustes. |
| 11 | No llegan los recordatorios | El cron no corre. En Vercel + Supabase falta el SQL de `pg_cron` (Ruta A, paso 7) o el `CRON_SECRET` del SQL no coincide. "Cron (recordatorios)" en Estado del sistema dice cuándo fue el último latido. |
| 12 | `supabase/setup.sql` falla con *already exists* | Las tablas ya existen (el build ya migró). No hace falta ejecutarlo. |
| 13 | Docker: Caddy no obtiene el certificado | El dominio todavía no apunta a la IP del servidor, o los puertos 80/443 están cerrados. |
| 17 | Vercel: una página se queda cargando y a los 5 minutos aparece *Task timed out after 300 seconds* | El pooler de Supabase (puerto 6543) se cuelga cuando recibe varias consultas encadenadas a la vez. La app ya lo evita (`max_pipeline: 1`) y además corta cada consulta a los 30 s con un error claro (`DB_QUERY_TIMEOUT` lo cambia). Si usas una versión anterior, actualiza el código y vuelve a desplegar. |
| 14 | Coolify/Docker: la compilación se corta sola ("Killed", código 137) | Se quedó sin memoria RAM. Usa un VPS de 4 GB o más, o agrega swap (Ruta C2, paso 1). |
| 15 | Coolify: el dominio muestra "no available server" o un certificado inválido | El registro A aún no apunta a la IP del VPS, o los puertos 80/443 están cerrados en el firewall del proveedor. Corrígelo y vuelve a desplegar. |
| 16 | Coolify: la app arranca y se cae ("Falta DATABASE_URL…") | Falta una variable de entorno. El log dice cuál; agrégala en Environment Variables y redespliega. |

## Olvidé mi contraseña

No hace falta ningún servicio de correo: se usa un código que solo puede poner quien administra el
servidor.

1. Abre [`docs/secretos.html`](secretos.html) (o `https://TU-CRM/secretos.html`) y copia el
   `RECOVERY_CODE`. Debe tener 20 caracteres o más.
2. Agrégalo como variable de entorno `RECOVERY_CODE`:
   - **Vercel:** Settings → Environment Variables (entorno *Production*) y después
     **Deployments → ⋯ → Redeploy**.
   - **Docker Compose:** en `.env`, y `docker compose up -d`.
   - **Coolify:** en Environment Variables, y **Redeploy**.
   - **Tu PC:** en `.env.local`, y reinicia `npm run local`.
3. Abre tu CRM, pulsa **¿Olvidaste tu contraseña?** e ingresa el código, tu correo y la contraseña
   nueva.
4. **Borra la variable `RECOVERY_CODE`** y vuelve a desplegar o reiniciar.

Cada código sirve una sola vez, hay un máximo de 10 intentos cada 15 minutos y al cambiar la
contraseña se cierran las sesiones abiertas. Quien tenga acceso a tus variables de entorno puede
cambiar la contraseña: protege tu cuenta del hosting con verificación en dos pasos.

## Seguridad

- **Crea la cuenta de administrador en cuanto despliegues.** Hasta entonces, quien abra tu URL puede
  registrarse como administrador.
- **Supabase: apaga la Data API** (**Integrations → Data API → Enable Data API**). El CRM no la usa:
  se conecta directo a la base. Como segunda barrera, las tablas traen RLS activado sin políticas, así
  que la clave pública del proyecto no puede leerlas ni escribirlas. No agregues políticas.
- Usa en `DATABASE_URL` el mismo usuario que crea las tablas (el que viene por defecto). Con otro
  usuario, RLS le ocultaría todos los datos.
- Usa contraseñas largas y los secretos generados con `docs/secretos.html`; no los reutilices.
- `.env` nunca se sube a GitHub (ya está en `.gitignore`).
- Si compartes tu pantalla, usa claves de prueba y **revócalas** al terminar.
- Con datos de salud o legales, eres responsable de tu instalación: revisa los respaldos de tu base
  (Supabase gratis no incluye recuperación a un punto en el tiempo) y quién tiene acceso.
