import { getAuth } from "@/lib/auth";

// Se crea la instancia al recibir la petición (no al compilar).
const handle = (request: Request) => getAuth().handler(request);

export const GET = handle;
export const POST = handle;
