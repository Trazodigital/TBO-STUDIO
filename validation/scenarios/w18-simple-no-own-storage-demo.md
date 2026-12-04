# Demostración guiada — solución sencilla, sin almacenamiento propio

@wish[W-18] Mantener responsabilidades separadas y una solución sencilla, sin almacenamiento propio.

- **Técnica:** demostración guiada.
- **Quién la realiza:** el arquitecto del proyecto, que acepta la versión en nombre de TBO.
- **Entorno:** staging y el panel del proyecto en Vercel.
- **Antes de empezar:** las pruebas automáticas pasaron.

> **Supuesto:** el cliente no dio un criterio de observación para este deseo; los criterios de abajo son la lectura de la tripulación de validación, observados desde fuera del producto, y quedan sujetos a la aceptación del arquitecto.

## Pasos

1. Abrir el despliegue de staging en el panel de Vercel y ver lo que publica.
2. Revisar los almacenamientos conectados al proyecto.
3. Enviar una consulta y buscar dónde queda guardada.

## Qué debe ver

- El despliegue publica sólo la página y sus dos servicios: la credencial de voz y el envío de la consulta.
- No hay base de datos ni almacenamiento propio conectado al proyecto.
- La consulta enviada sólo queda en la hoja de destino; la página no la conserva tras cerrarse.

**Pasa** si la consulta vive únicamente en el destino comercial y el despliegue no tiene más piezas que esas tres.
