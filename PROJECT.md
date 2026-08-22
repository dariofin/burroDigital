# BURRO DIGITAL

## Objetivo

Convertir el Burro Digital existente —una aplicación web funcional para lectura de letras de murga— en una versión **estándar, reutilizable y mantenible**, independiente de cualquier conjunto concreto.

Stack: **HTML / CSS / JavaScript**, compatible con hosting web convencional y sin backend inicialmente.

No reconstruir desde cero: **auditar y evolucionar el sistema existente preservando su funcionalidad**.

---

## Arquitectura objetivo

Separar claramente:

- **Core:** HTML, CSS, JS y toda la lógica común.
- **Configuración:** `config.json`, no editable por el cliente.
- **Branding:** `assets/logo.jpg`.
- **Contenido:** `lyrics/`.
- **Desarrollo:** código fuente, herramientas, documentación y pruebas.
- **Producción:** `dist/`, conteniendo únicamente lo necesario para ejecutar el sistema.

El cliente nunca debe necesitar modificar HTML, CSS, JS ni JSON.

---

## Contenido

`lyrics/` es la fuente de verdad del repertorio.

Soportar:

- `.txt`
- `.rtf`

Agregar/eliminar/reemplazar un archivo debe agregar/eliminar/reemplazar automáticamente el tema al cargar la aplicación.

El RTF se utiliza únicamente como fuente de texto: ignorar su formato visual y conservar correctamente saltos de línea y espacios.

Ignorar silenciosamente archivos con otras extensiones y archivos ocultos/auxiliares.

Los nombres de archivo controlan el orden mediante prefijo numérico:

```text
01_La_retirada.txt
02_Despedida.rtf
```

El nombre mostrado debe ser amigable, separándolo del nombre técnico sanitizado cuando corresponda.

---

## Códigos especiales

La implementación actual contiene códigos propios que pueden modificar la presentación mediante CSS.

Ejemplo:

```text
(𝄞 música: "nombretema" - autor)
```

También existen comportamientos específicos relacionados con RTF, como `\par`.

**No asumir ni reconstruir estos códigos de memoria.** Durante la auditoría deben descubrirse, documentarse y preservarse todos los que realmente utilice el sistema actual.

---

## Configuración y branding

`config.json` contiene la configuración de instalación, inicialmente al menos:

- nombre del conjunto;
- futuras variables extensibles.

El cliente no edita el JSON.

El logo será siempre:

```text
assets/logo.jpg
```

El cliente podrá reemplazar ese archivo mediante FTP sin modificar código.

---

## Funcionalidades que deben conservarse

La interfaz actual se mantiene inicialmente.

Conservar:

- selección de tema;
- nombre del tema;
- Play;
- Pause;
- Rebobinar → vuelve al principio;
- teleprompter continuo;
- velocidades X1 / X2 / X3;
- al llegar al final → detenerse;
- cambiar tema → cargar desde el principio y quedar pausado;
- pantalla completa;
- modo oscuro;
- PRO1;
- PRO2.

El teleprompter debe ser continuo y suave, no línea por línea. La implementación actual de velocidad presenta problemas y debe diagnosticarse y corregirse.

### PRO

El cambio entre NORMAL / PRO1 / PRO2 puede hacerse durante la reproducción sin perder posición.

- **PRO1:** oculta los últimos `X` caracteres de las líneas impares de cada párrafo.
- **PRO2:** oculta los últimos `X` caracteres de todas las líneas.
- `X` es una constante interna, no configurable por el usuario.
- Los caracteres no se eliminan: se vuelven visualmente invisibles usando el color del fondo, conservando su espacio.

---

## Cliente

No habrá panel web de subida de archivos inicialmente.

El cliente administra principalmente el repertorio mediante FTP:

```text
lyrics/
```

Puede subir, reemplazar o eliminar letras.

El logo puede reemplazarse mediante:

```text
assets/logo.jpg
```

El objetivo es que un usuario con conocimientos informáticos mínimos pueda mantener el repertorio sin tocar el código.

---

## Principio de desarrollo

**Comprender → planificar → aprobar decisiones importantes → implementar → probar.**

No introducir tecnologías, dependencias o complejidad innecesarias.

La prioridad es:

**funcionamiento → compatibilidad → seguridad → simplicidad → mantenibilidad → extensibilidad.**
