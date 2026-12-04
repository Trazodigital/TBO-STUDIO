# Demostración guiada — producto primero, tecnología después

@wish[W-19] Definir primero el producto y decidir después su tecnología y despliegue.

- **Técnica:** demostración guiada (revisión de lo entregado).
- **Quién la realiza:** el arquitecto del proyecto, que acepta la versión en nombre de TBO.
- **Entorno:** el repositorio de la versión y su despliegue en staging.
- **Antes de empezar:** las pruebas automáticas pasaron.

> **Supuesto:** este deseo es una restricción del proceso, no algo que un visitante vea; el criterio de abajo es la lectura de la tripulación de validación y queda sujeto a la aceptación del arquitecto.

## Pasos

1. Abrir los deseos y los diagramas aprobados y comprobar que no fijan proveedor de alojamiento.
2. Comprobar que la elección de tecnología y despliegue de esta versión está registrada como una decisión aparte, aprobada después de los diagramas.
3. Comprobar que el despliegue de staging es el que esa decisión eligió.

## Qué debe ver

- La definición del producto no depende de Vercel ni de Hostinger.
- La tecnología y el despliegue se eligieron en una decisión propia, posterior y aprobada.

**Pasa** si la definición del producto y la decisión de tecnología están separadas y en ese orden.
