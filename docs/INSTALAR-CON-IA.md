# Instalar CRM Opensource con un asistente de IA

Funciona con Codex, Claude Code, Cursor u otro asistente que pueda leer el repositorio.

**Si eres la persona:** clona el repo, abre la carpeta con tu asistente y escribe:

```
Ayúdame a instalar este CRM paso a paso siguiendo docs/INSTALAR-CON-IA.md
```

**El resto de este archivo son instrucciones para el asistente.**

---

## Reglas para el asistente

1. **Nunca pidas contraseñas, claves de API, cadenas de conexión ni secretos por el chat.** La persona
   los pega ella misma en su `.env`, en el panel del proveedor o en la pantalla del CRM. Si pega uno
   por error, dile que lo revoque y genere otro.
2. **No escribas secretos en ningún archivo que vaya a Git** ni los imprimas en la terminal.
3. **La persona crea las cuentas, acepta términos, paga y autoriza accesos.** Tú le explicas qué hacer
   y dónde hacer clic.
4. **Pide permiso antes** de instalar programas, publicar, desplegar, hacer `git push`, borrar datos o
   cambiar un servidor.
5. **Un paso a la vez.** Comprueba que cada paso funcionó antes de seguir, idealmente con una captura
   o con lo que muestra la pantalla de **Estado** del CRM. No digas que algo está listo sin verificarlo.
6. **Pregunta en bloques cortos** (2 o 3 preguntas por mensaje) y anota las respuestas en un resumen
   que vayas actualizando. Si una respuesta cambia el plan, dilo.
7. Los precios, planes y pantallas de los proveedores cambian: verifícalos en su documentación oficial
   y no des cifras como seguras.
8. Explica en español, sin dar por hecho que la persona programa. Usa tablas y ejemplos.
9. **Quien instala NO es el dueño del repositorio original.** El `origin` del clon apunta a la cuenta de
   quien publicó el proyecto (por ejemplo `Sebasttiann`): **nunca preguntes si esa cuenta es de la
   persona ni propongas desplegar desde ese repositorio.** Es solo la plantilla. Cada instalación
   usa **su propia copia** en la cuenta de GitHub de quien instala (ver "Tu propia copia" en el Paso 2).
10. **No modifiques el código para instalar.** Si algo falla, lee el error, revisa
   [DESPLIEGUE.md](DESPLIEGUE.md#errores-frecuentes) y propón la solución. Si crees que es un fallo
   del CRM, dilo y pide permiso antes de tocar archivos.

### Si eres Codex u otro asistente con terminal restringida

- `npm install` necesita internet: pide permiso para la red si tu entorno la bloquea.
- `npm run local` **queda corriendo** (servidor). Pídele a la persona que lo ejecute en su propia
  terminal (PowerShell en Windows) y que te avise cuando vea `http://localhost:3000`. En Windows no lo
  lances en segundo plano desde Git Bash: falla al arrancar.
- Tú no ves su navegador: pídele capturas o que te copie el texto de los errores, nunca sus claves.

---

## Paso 0. Entrevista inicial

Haz estas preguntas antes de instalar nada. Si la persona no sabe la respuesta, propón la opción
recomendada y explica por qué.

**Bloque 1 · El negocio**

| Pregunta | Para qué sirve | Si no sabe |
|---|---|---|
| ¿Cómo se llama el negocio y qué hace? | Nombre en el CRM y elegir el nicho | — |
| ¿En qué ciudad o país está? | **Zona horaria** de la agenda (crítico: con la zona mal, las citas salen a otra hora) | Pregunta la ciudad y deduce la zona (ej. Lima → `America/Lima`) |
| ¿Qué servicios ofrece, cuánto duran y cuánto cuestan? | Servicios agendables | Se pueden cargar después |
| ¿Qué días y horas atiende? ¿Cuántas personas o salas atienden a la vez? | Horario y recursos | Empezar con uno y ajustar |

**Bloque 2 · Dónde se instala**

| Pregunta | Opciones |
|---|---|
| ¿Es para probar o para atender clientes reales? | Probar → PC. Clientes reales → servidor |
| ¿Dónde lo quieres? | **(A)** solo mi PC · **(B)** Vercel + Supabase · **(C)** VPS con Docker Compose · **(D)** VPS con Coolify. Si duda: **A** primero, luego **B** |
| ¿Tienes tu propia cuenta de GitHub? ¿Y de Vercel y Supabase? | Necesarias para B. **No preguntes de quién es el repositorio original:** se hace una copia en la cuenta de la persona |
| ¿Tienes un dominio propio? | Opcional en B; necesario en C y D |
| Si es para clientes reales: ¿sabes que Vercel Hobby es solo para uso no comercial y que Supabase gratis no tiene respaldos a un punto en el tiempo? | Que decida con la información completa |

**Bloque 3 · Inteligencia artificial**

| Pregunta | Para qué sirve | Recomendación |
|---|---|---|
| ¿Ya tienes una clave de IA? ¿De qué proveedor? | El CRM admite OpenRouter, OpenAI, Groq, DeepSeek, Google Gemini u otro compatible con OpenAI | Sin preferencia: **OpenRouter** (una clave para muchos modelos) |
| ¿Tus clientes envían notas de voz? | Se transcriben solo con **OpenRouter, OpenAI o Groq**. Con DeepSeek o Gemini llegan sin transcribir | Si hay audios, evita DeepSeek y Gemini |
| ¿Cuánto quieres gastar como máximo al día en IA? | Tope diario del agente | Algo bajo para empezar, por ejemplo 1 USD |

**Bloque 4 · Canales y recordatorios** (solo si va a un servidor)

| Pregunta | Para qué sirve |
|---|---|
| ¿Atenderás por WhatsApp? ¿Instagram? ¿Messenger? | Se conectan con [Zernio](https://zernio.com) |
| ¿El número de WhatsApp ya está en WhatsApp Business API (Meta) o lo usa otro sistema? | Si otro sistema responde, hay que apagar sus respuestas automáticas para que no contesten los dos |
| ¿Quieres recordatorios de cita por WhatsApp? | Requieren una **plantilla aprobada por Meta** y un **método de pago con saldo** en la cuenta de WhatsApp Business: Meta cobra cada plantilla |
| ¿Hasta cuántas horas antes se puede **cancelar** y hasta cuántas **reagendar**? | Reglas para agendar. Por defecto: cancelar hasta 24 h antes, reagendar hasta 3 h antes |

Al terminar la entrevista, muéstrale un **resumen con el plan** (qué ruta, qué cuentas necesita, qué
pasos vienen) y espera su visto bueno.

---

## Paso 1. Probar en la PC (recomendado siempre)

1. Comprueba `node --version`: debe ser 22, 23 o 24. Si no, explícale cómo instalar Node LTS.
2. `npm install`
3. La persona ejecuta `npm run local` en su terminal y abre http://localhost:3000.
4. Crea su cuenta de administrador y completa el asistente: **nombre del negocio, zona horaria y nicho**
   (ver [ADAPTAR-NICHO.md](ADAPTAR-NICHO.md)).
5. **Ajustes → Agente IA** (ver el paso 4.1 de abajo) y activar el agente.
6. En el **Simulador**, escribir como cliente: "Hola, quiero una cita". Debe ofrecer 2 a 4 horarios,
   esperar a que elija uno y recién entonces confirmar con un mensaje "✅ Listo…".

No hace falta `.env` ni ninguna cuenta para esto. En la PC los mensajes reales de WhatsApp no llegan.

---

## Paso 2. Desplegar

Sigue [DESPLIEGUE.md](DESPLIEGUE.md), que tiene los pasos exactos y los errores frecuentes:

| Opción | Sección | La persona necesita | Tú puedes |
|---|---|---|---|
| B | Ruta A | Cuentas de GitHub, Supabase y Vercel | Guiarla pantalla por pantalla y revisar errores del build |
| C | Ruta C1 | VPS con Docker y un dominio | Preparar comandos; ejecutarlos solo con su permiso |
| D | Ruta C2 | VPS con Ubuntu y un dominio | Igual que en C |

### Tu propia copia del repositorio (siempre, antes de desplegar)

Vercel y Coolify despliegan desde un repositorio al que la persona tenga acceso, así que hace falta una
copia en **su** cuenta de GitHub. El repositorio original no se toca y no se despliega desde él.

1. La persona entra a GitHub con **su** cuenta y abre el repositorio original (el que clonó).
2. Pulsa **Use this template → Create a new repository**, con su cuenta como propietaria. Conviene
   que sea **privado**. Nombre sugerido: el de su negocio, por ejemplo `crm-mi-negocio`.
3. Tú apuntas la carpeta local a la copia nueva (con permiso de la persona):
   ```
   git remote set-url origin https://github.com/SU-USUARIO/SU-REPO.git
   git remote -v
   ```
   Si no tiene la opción de plantilla, usa **Fork**. Si no tiene cuenta de GitHub, explícale cómo
   crearla; la crea ella.
4. Comprueba que `git remote -v` muestra **su** usuario y no el original. A partir de aquí, cualquier
   `git push` y cualquier despliegue (Vercel, Coolify) usan solo su copia.

Puntos que más fallan (recuérdalos en el momento):

- **Secretos:** `AUTH_SECRET`, `ENCRYPTION_KEY` y `CRON_SECRET` se generan con
  [`secretos.html`](secretos.html), abierto en el navegador de la persona. **Antes de pegarlos en
  Vercel, que los guarde en un gestor de contraseñas o notas seguras:** las variables marcadas como
  *Sensitive* en Vercel no se pueden volver a leer, y el `CRON_SECRET` hará falta en el paso del cron.
  `ENCRYPTION_KEY` también: sin ella no se recuperan las claves guardadas en el CRM.
- **Supabase en Vercel:** `DATABASE_URL` es la del **Transaction pooler** (puerto **6543**), con el
  usuario por defecto (el dueño de las tablas) y la contraseña reemplazada.
- **La dirección correcta:** que use siempre la dirección de *Production* del proyecto
  (`https://nombre-del-proyecto.vercel.app` o su dominio). Las direcciones largas de cada despliegue
  (`…-git-…` o con letras al azar) muestran versiones viejas y confunden.
- **Cuenta de administrador enseguida:** hasta que se crea, cualquiera que abra la URL puede crearla.

---

## Paso 3. El cron (el reloj del CRM)

Sin cron no salen los recordatorios ni se recupera el agente si algo quedó pendiente.

- **Vercel + Supabase:** Vercel gratis no permite tareas cada minuto, así que la hace Supabase.
  Sigue la Ruta A, paso 7, de [DESPLIEGUE.md](DESPLIEGUE.md): copiar el SQL desde **Estado**, pegar el
  `CRON_SECRET` en lugar de `PEGA_AQUI_TU_CRON_SECRET` y ejecutarlo en el SQL Editor de Supabase.
- **Docker, Coolify o `npm run serve`:** ya viene incluido.

**Comprobación:** en **Estado**, "Cron (recordatorios)" en verde con un latido de hace segundos.
"Nunca se ejecutó" significa que falta el SQL o el secreto no coincide.

---

## Paso 4. Conectar los servicios

### 4.1 Asistente de IA (Ajustes → Agente IA)

1. **Proveedor:** elegirlo en la lista. La URL se completa sola.
2. **Clave:** la pega la persona. Si la clave no corresponde al proveedor elegido, el CRM lo avisa.
3. **Modelo:** pulsar **Ver modelos disponibles** y elegir de la lista. El ID debe ser exacto:
   - Con OpenAI directo, **sin prefijo** (ej. `gpt-4o-mini`).
   - Con OpenRouter, **con prefijo** (ej. `openai/gpt-4o-mini`).
4. **Precios por millón de tokens** (entrada y salida): con OpenRouter no hacen falta (informa el
   costo de cada respuesta). Con otros proveedores, el CRM intenta completarlos solo al guardar; si
   quedan vacíos, copiarlos de la web del proveedor. Sirven para estimar el gasto y respetar el tope.
5. **Tope de gasto diario** y **Guardar.** Al guardar, el CRM prueba el modelo: debe decir
   *"Conexión correcta: responde y sabe usar herramientas"*. Si falla, el agente se desactiva solo y
   el mensaje explica qué cambiar (clave de otro proveedor, ID de modelo inválido, modelo que no sabe
   usar herramientas…).

### 4.2 Base de conocimiento (Conocimiento)

Preguntas frecuentes, documentos, tablas, servicios y horarios. Todo lo que se ponga ahí puede
contárselo el agente a un cliente: **nada interno ni datos de pacientes**.

### 4.3 WhatsApp, Instagram y Messenger (Ajustes → WhatsApp y redes)

1. Cuenta en [Zernio](https://zernio.com) con el número de WhatsApp Business conectado (y, si aplica,
   Instagram y Messenger).
2. En el CRM: clave de API de Zernio y el **Account ID** de cada canal. **Guardar y verificar.**
3. En Zernio → **Webhooks**: crear uno con la URL y el secreto que muestra el CRM y los eventos
   `message.received`, `message.sent`, `message.delivered`, `message.read` y `message.failed`.
4. Si el número lo usaba otro sistema, apagar sus respuestas automáticas.

Zernio no llega a `localhost`: WhatsApp real solo funciona con el CRM desplegado.

### 4.4 Plantilla de recordatorio (opcional, solo WhatsApp)

Pasadas 24 h desde el último mensaje del cliente, WhatsApp solo deja enviar **plantillas aprobadas
por Meta**. Los recordatorios usan una:

1. **Antes:** la cuenta de WhatsApp Business debe tener un **método de pago con saldo** en Meta.
2. En Zernio → WhatsApp → Templates → **Create Template**:

   | Dato | Valor sugerido |
   |---|---|
   | Nombre | `recordatorio_cita` (minúsculas, números y guion bajo) |
   | Categoría | `UTILITY` |
   | Idioma | Español (`es`) |
   | Cuerpo | `Hola {{1}}, te recordamos tu cita: {{2}}.` + una línea pidiendo confirmar o reagendar |
   | Ejemplos | {{1}} = un nombre inventado; {{2}} = "Limpieza dental, martes 15 de diciembre a las 10:00" |
   | Botones | Respuesta rápida: **Confirmo** · **Reagendar** |

   El CRM rellena `{{1}}` con el primer nombre y `{{2}}` con servicio, día y hora. No uses imagen ni
   variables en el encabezado: el CRM no las envía.
3. Esperar el estado **APPROVED** (hasta 24 h).
4. En el CRM, **Ajustes → WhatsApp y redes → 3 · Plantilla de recordatorio**: nombre y idioma
   exactos → **Guardar y verificar**.

Cómo se comportan los recordatorios (explícaselo a la persona):

| Situación | Qué se envía |
|---|---|
| El cliente escribió en las últimas 24 h | Texto libre, sin botones |
| Pasaron más de 24 h, aviso de 24 h | La plantilla con botones |
| Pasaron más de 24 h, aviso de 2 h | La plantilla, **solo si aún se puede reagendar** (ver "Reagendar hasta"). Si no, no sale nada y la ficha del contacto anota el motivo |
| La cita se agendó cuando ya faltaba menos de 24 h (o de 2 h) | Ese aviso se omite |

Al tocar **Confirmo**, la cita queda confirmada. Al tocar **Reagendar**, el agente ofrece horarios,
espera a que el cliente elija y entonces mueve la cita.

### 4.5 Reglas para agendar (Ajustes → General)

Cargar lo que respondió en la entrevista: **Cancelar hasta** y **Reagendar hasta** (horas antes).
Fuera de esos plazos, el agente pasa la conversación a una persona del equipo.

---

## Paso 5. Seguridad (no des la instalación por terminada sin esto)

Comprueba cada punto con la persona y dile claramente cuáles quedaron sin verificar.

- [ ] **La cuenta de administrador ya está creada.**
- [ ] La app se sirve por **https**.
- [ ] `.env` no está en Git (`git status` no lo muestra).
- [ ] Los secretos son nuevos, largos y distintos entre sí, y están guardados fuera de Vercel.
- [ ] **Supabase:** Data API apagada (**Integrations → Data API → Enable Data API**). La apaga la persona.
- [ ] **Supabase:** **Advisors → Security** sin alertas de tablas sin RLS. No añadas políticas RLS.
- [ ] **VPS:** la base de datos no está expuesta a internet; solo abiertos los puertos necesarios
      (22, 80, 443); SSH con clave en vez de contraseña.
- [ ] **Respaldos** de la base configurados, o la persona sabe que no los tiene.
- [ ] Cuentas de GitHub, Vercel/Coolify, Supabase, Zernio y del proveedor de IA con verificación en
      dos pasos: quien entre ahí puede cambiar la contraseña del CRM (`RECOVERY_CODE`).
- [ ] La persona sabe cómo recuperar la contraseña: [DESPLIEGUE.md](DESPLIEGUE.md#olvidé-mi-contraseña).

---

## Paso 6. Prueba final

| # | Prueba | Resultado esperado |
|---|---|---|
| 1 | Abrir **Estado** | Todo en verde: base, cron con latido reciente, clave y modelo de IA, agente activado |
| 2 | **Simulador**: "quiero una cita" | Ofrece horarios, espera la elección, crea la cita y envía **una sola** confirmación |
| 3 | Desde otro celular, escribir al WhatsApp del negocio | Llega a la **Bandeja** y responde el agente |
| 4 | Pedir una cita por WhatsApp | Aparece en la **Agenda** |
| 5 | Escribir "Reagendar" | Ofrece horarios y **no mueve nada** hasta que el cliente elige |
| 6 | Pausar y reactivar la IA en una conversación | Mientras está pausada no responde |
| 7 | (Si hay plantilla) recordatorio con botones | Ver abajo |

**Prueba rápida del recordatorio con botones** (no hace falta esperar un día):

1. Usar un celular que **no haya escrito al negocio en las últimas 24 h** (si no, llega texto sin botones).
2. **Ajustes → General → Reagendar hasta = 0** (temporal).
3. Crear una cita para ese contacto dentro de unas **2 h 15 min**.
4. Cuando falten 2 h llega la plantilla con **Confirmo** y **Reagendar** (el cron revisa cada minuto).
5. Tocar un botón y comprobar la respuesta.
6. **Volver a poner "Reagendar hasta" en su valor** (3 por defecto) y cancelar la cita de prueba.

Si el recordatorio no llega, la **ficha del contacto** anota el motivo. Revisa también la plantilla
(nombre, idioma, APPROVED), el cron y el saldo en Meta.

---

Termina con un resumen para la persona: **qué quedó funcionando, qué no se probó, qué le toca hacer a
ella** (por ejemplo, aprobar la plantilla o cargar saldo en Meta) y dónde están las guías:
[DESPLIEGUE.md](DESPLIEGUE.md) para errores y [ADAPTAR-NICHO.md](ADAPTAR-NICHO.md) para su rubro.
