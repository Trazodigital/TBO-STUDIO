# Demostración guiada — la voz se corta a mitad de la consulta

@wish[W-20] Conservar mis datos si falla la voz y poder continuar escribiendo.

- **Técnica:** demostración guiada (los fallos al iniciar la voz los cubre la prueba automática del mismo deseo).
- **Quién la realiza:** el arquitecto del proyecto, que acepta la versión en nombre de TBO.
- **Entorno:** staging con la clave real del asistente de voz y el receptor y la hoja de pruebas.
- **Antes de empezar:** las pruebas automáticas pasaron; un navegador con micrófono.

## Pasos

1. Activar la voz y dictar nombre, correo y tipo de proyecto.
2. Con la sesión abierta, desconectar la red del equipo.
3. Volver a conectarla, terminar la consulta escribiendo y enviarla.

## Qué debe ver

- Tras el corte, lo dictado sigue en el formulario y la página no reconecta la voz sola.
- La consulta enviada llega a la hoja de pruebas con lo dictado y lo escrito.

**Pasa** si nada de lo dictado antes del corte se pierde y la consulta termina escribiendo.
