# Demostración guiada — detectar fallos sin exponer datos personales

@wish[W-16] Detectar fallos del servicio sin exponer información personal de los visitantes.

- **Técnica:** demostración guiada en Grafana.
- **Quién la realiza:** el arquitecto del proyecto, que acepta la versión en nombre de TBO.
- **Entorno:** staging con Grafana real (registros del servidor y telemetría del navegador) y el receptor de pruebas.
- **Antes de empezar:** las pruebas automáticas pasaron; acceso de lectura a Grafana.

## Pasos

1. Con un nombre y un correo de prueba inconfundibles, provocar un fallo de envío: dejar el receptor de pruebas sin responder (o apuntar staging a un receptor que no exista) y enviar.
2. Provocar un fallo de voz: bloquear la conexión de red mientras la voz está activa.
3. Abrir Grafana y buscar los dos fallos de los últimos minutos.
4. Buscar en registros y telemetría el nombre, el correo, el teléfono y el texto del mensaje de prueba.

## Qué debe ver

- Ambos fallos aparecen en Grafana, con la hora y el tipo de fallo.
- Ninguno de los datos de prueba aparece en ningún registro ni evento, tampoco audio ni credenciales.

**Pasa** si los fallos se ven en Grafana y la búsqueda de cada dato personal de prueba no devuelve nada.
