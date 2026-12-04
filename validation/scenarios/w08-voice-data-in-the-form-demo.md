# Demostración guiada — lo aceptado del asistente aparece en el formulario

@wish[W-08] Ver reflejada en el formulario la información aceptada del asistente.

- **Técnica:** demostración guiada.
- **Quién la realiza:** el arquitecto del proyecto, que acepta la versión en nombre de TBO.
- **Entorno:** staging con la clave real del asistente de voz.
- **Antes de empezar:** las pruebas automáticas pasaron; un navegador con micrófono.

## Pasos

1. Escribir a mano el nombre «Ana».
2. Activar la voz y decir: «Me llamo Laura, mi correo es laura arroba ejemplo punto com».
3. Ante la pregunta de sustituir el nombre escrito a mano, **rechazarla**.
4. Decir de nuevo el nombre y, esta vez, **aceptar** la sustitución.
5. Decir un tipo de proyecto que TBO no ofrece (por ejemplo «una cafetería») y después uno que sí («una tienda en línea»).
6. Decir un correo sin arroba.

## Qué debe ver

- El correo dictado aparece en su campo sin preguntar, porque no se había escrito nada.
- Rechazar deja «Ana»; aceptar deja «Laura». Nunca se sustituye lo escrito a mano sin preguntar.
- Lo que no existe en las opciones de TBO y el correo sin arroba no cambian nada en el formulario.
- La opción válida aparece como respuesta con su nombre legible, no con un código.

**Pasa** si sólo lo aceptado aparece en el formulario y lo escrito a mano nunca se pierde sin permiso.
