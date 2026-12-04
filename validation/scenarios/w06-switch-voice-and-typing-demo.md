# Demostración guiada — alternar voz y escritura

@wish[W-06] Alternar voz y escritura para completar una misma consulta y resumen.

- **Técnica:** demostración guiada.
- **Quién la realiza:** el arquitecto del proyecto, que acepta la versión en nombre de TBO.
- **Entorno:** la versión desplegada en staging (vista previa de Vercel) con la clave real del asistente de voz, el receptor y la hoja de pruebas de staging, y Grafana real.
- **Antes de empezar:** las pruebas automáticas de la versión pasaron; un navegador de escritorio con micrófono.

## Pasos

1. Abrir la página de staging. Escribir el nombre a mano.
2. Pulsar el micrófono, aceptar el permiso y, cuando el orbe indique que escucha, decir la empresa y el teléfono.
3. Apagar el micrófono y escribir el correo a mano.
4. Volver a pulsar el micrófono y dictar el tipo de proyecto y el presupuesto.
5. Contestar a mano las dos preguntas restantes, escribir un mensaje y pasar a TU BRIEF.

## Qué debe ver

- Lo dictado aparece en los mismos campos que lo escrito, en el orden del formulario.
- TU BRIEF reúne en una sola consulta lo dicho y lo escrito, sin datos repetidos ni perdidos.
- En ningún momento hubo que elegir entre «formulario» o «voz»: ambos estaban disponibles.

**Pasa** si el resumen final contiene exactamente lo que se dijo y lo que se escribió.
