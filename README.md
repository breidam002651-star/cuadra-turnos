# Cuadra

Malla de turnos para una empresa, de 1 a 300 personas. El horario lo calcula Google OR-Tools. WhatsApp solo convierte el mensaje en un JSON y un coordinador aprueba el cambio.

Este repositorio es un proyecto aparte. No comparte código ni despliegue con otras tiendas.

## Qué se corrigió del encargo

- El modelo de lenguaje no arma turnos. Si entiende mal la frase, hay reglas locales que cubren "mañana", "hoy", un día de la semana y una fecha. El modelo solo entra cuando la lectura queda débil y existe `LLM_API_KEY`.
- Una ausencia por WhatsApp no reescribe la malla sola. Deja una propuesta. El botón Aprobar corre el reajuste y congela el resto de la semana.
- 300 personas por 31 días en un solo CP-SAT se pasa del tiempo de una pantalla. Se resuelve de a una semana, pasando el turno del domingo para respetar las 12 horas.
- El número de WhatsApp se guarda en E.164 y es único entre activos, para saber de qué empresa llega el mensaje.
- La malla funciona en el navegador sin Supabase, para poder operarla el primer día. Supabase es el modo de varias personas y tiempo real.
- Vercel no ejecuta OR-Tools. El frontend va en Vercel y el motor Python en Render o Railway.

## Carpetas

```
frontend/     Next.js. Esto es lo que despliega Vercel.
backend/      FastAPI, solver.py y el webhook.
supabase/     schema.sql
ejemplos/     CSV de personal
```

## Probar en local

```bash
cd frontend
npm install
npm run dev
```

Abre el tablero, entra como administrador y pulsa Generar semana.

```bash
cd backend
pip install -r requirements.txt
python tests/test_solver.py
python tests/test_parser.py
uvicorn main:app --port 8000
```

## Subir a GitHub y Vercel

1. Crea un repositorio nuevo, vacío. No uses el de otro proyecto.
2. Sube esta carpeta `turnos` como raíz de ese repositorio.
3. En Vercel, importa ese repositorio.
4. En Root Directory escribe `frontend`.
5. No hace falta variable para el primer despliegue: el tablero de demostración queda usable.
6. Cuando tengas Supabase, ejecuta `supabase/schema.sql` en el editor SQL y agrega en Vercel `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

## Motor y WhatsApp

En Render, el servicio usa el Dockerfile de `backend/`. El comando ya está en la imagen.

Variables del motor: `SOLVER_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`. El LLM es opcional.

En Vercel agrega `SOLVER_URL` con la URL pública de Render, sin barra final, y el mismo `SOLVER_API_KEY`.

El webhook que configuras en Meta es:

```
https://tu-motor.onrender.com/webhook/whatsapp
```

Meta envía el reto a ese GET. Los mensajes llegan al POST. Si el número no está en `employees.phone_e164`, se ignora.
