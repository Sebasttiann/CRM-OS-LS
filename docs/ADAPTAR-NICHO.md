# Adaptar el CRM a tu negocio

CRM Opensource sirve para **negocios de servicios que atienden con cita**: clínicas dentales, estudios
jurídicos, estética y peluquerías, consultorios de psicología o nutrición, veterinarias, talleres,
academias, consultorías, inmobiliarias y otros. Una instalación es un negocio.

Se adapta con un **paquete de nicho**: un archivo de datos (JSON) con el vocabulario, las etapas, los
campos de la ficha, los servicios, el horario y la personalidad del agente. No hay que programar.

## Desde la app (sin tocar código)

En **Ajustes → Nicho** puedes:

1. **Elegir un nicho incluido:** clínica dental, abogados u "Otro negocio de servicios".
2. **Crear un nicho con IA:** describe tu negocio y la app propone el paquete (necesita tu clave de IA).
3. **Usar tu propia IA:** copia las instrucciones que da la pantalla, pégalas en tu asistente y trae
   de vuelta el JSON.
4. **Exportar o importar** el JSON.

Siempre verás una vista previa antes de aplicar. Después completa la **Base de conocimiento** con tus
precios, preguntas frecuentes, documentos y horarios reales.

## Añadir un nicho al repositorio

Para quien quiera incluirlo en la lista de instalación (a mano o con un asistente de IA):

1. Copia `src/niche/packs/general.json` a `src/niche/packs/<nicho>.json`.
2. Edítalo. El formato exacto y sus reglas están en [`src/niche/schema.ts`](../src/niche/schema.ts).
3. Regístralo en `src/niche/packs/index.ts`, antes de `general`.
4. Ejecuta `npm test` y pruébalo con `npm run local -- --reset --sin-datos`.
   **`--reset` borra tu base local.**

| Parte del paquete | Qué define |
|---|---|
| `terminology` | Cómo se llaman las cosas: "Paciente" o "Cliente", "Cita" o "Visita" |
| `pipeline` | Las etapas por las que pasa una persona |
| `custom_fields` | Datos propios de la ficha; con `agent_ask` el agente intenta averiguarlos |
| `services` | Servicios, duración y precio |
| `agent` | Nombre, tono, instrucciones, límites, saludo y mensaje de traspaso |
| `faq` | Preguntas frecuentes iniciales |
| `availability_default` | Horario de atención inicial |

En los límites del agente (`disclaimers`) indica lo que **no** debe hacer en tu rubro: por ejemplo, no
diagnosticar en salud ni dar opiniones legales.

## Qué no se adapta con un paquete

Pedidos de tienda en línea, inventario, facturación, varios expedientes por cliente o varias sucursales
requieren programar funciones nuevas.
