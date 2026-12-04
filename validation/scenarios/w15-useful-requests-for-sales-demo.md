# Demostración guiada — solicitudes útiles para el seguimiento comercial

@wish[W-15] Recibir solicitudes con contacto y contexto útiles para el seguimiento comercial.

- **Técnica:** demostración guiada.
- **Quién la realiza:** el arquitecto del proyecto, que acepta la versión en nombre de TBO.
- **Entorno:** staging con el receptor de pruebas y la hoja de pruebas, separada de la comercial.
- **Antes de empezar:** las pruebas automáticas pasaron (entre ellas la que encuentra la fila en la hoja).

## Pasos

1. Enviar una consulta completa: nombre, teléfono, empresa, correo, las cuatro respuestas y un mensaje.
2. Enviar otra omitiendo teléfono, empresa, presupuesto y mensaje.
3. Abrir la hoja de pruebas como lo haría quien atiende las consultas de TBO.

## Qué debe ver

- Una fila por consulta, con todos los datos que se dieron y en una forma que permite contestar sin preguntar de nuevo.
- Los datos omitidos aparecen vacíos o como «Sin especificar», sin inventar valores.
- Las respuestas se pueden leer sin conocer códigos internos, o con una correspondencia evidente.

**Pasa** si, leyendo sólo la hoja, el arquitecto podría iniciar la conversación comercial con cada visitante.
