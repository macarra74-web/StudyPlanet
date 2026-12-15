# 🌍 StudyPlanet

**Tu espacio personal para organizar tus estudios.**

StudyPlanet es una aplicación web para organizar asignaturas, unidades, exámenes y documentos desde un único lugar.

## 🚀 Abrir la aplicación

👉 **[Abrir StudyPlanet](https://studyplanet-81r8.netlify.app)**

Puedes abrir la aplicación directamente desde ese enlace, sin necesidad de descargar el código.

## ✨ Características

- 📚 Organización de asignaturas y unidades.
- 📝 Registro de exámenes, fechas, calificaciones y observaciones.
- 📅 Calendario para consultar las fechas de examen.
- 🔄 Seguimiento de recuperaciones.
- 📎 Gestión de documentos asociados a las unidades.
- 👤 Registro, inicio y cierre de sesión.
- ☁️ Almacenamiento de datos mediante Supabase.

## 🛠️ Tecnologías

- HTML5, CSS3 y JavaScript.
- [Supabase](https://supabase.com/) — autenticación, base de datos y almacenamiento.
- [GitHub](https://github.com/) — alojamiento del código fuente.
- [Netlify](https://www.netlify.com/) — despliegue de la aplicación.

## 🗄️ Base de datos

StudyPlanet utiliza Supabase. Las tablas principales son:

| Tabla | Uso |
|---|---|
| `subjects` | Asignaturas |
| `units` | Unidades de cada asignatura |
| `exams` | Exámenes y calificaciones |
| `documents` | Documentos asociados a las unidades |

El proyecto utiliza políticas de seguridad RLS para restringir el acceso a los datos de cada usuario. Los documentos se guardan en un bucket privado de Supabase.

## 💻 Ejecutar el proyecto en local

1. Clona o descarga este repositorio.
2. Abre la carpeta del proyecto con Visual Studio Code.
3. Comprueba que la configuración pública de Supabase corresponde a tu proyecto.
4. Abre `index.html` con Live Server o utiliza un servidor local equivalente.

> **Seguridad:** nunca publiques claves secretas de Supabase. En particular, no incluyas la clave `service_role` en el código del navegador ni en el repositorio.

## 📁 Estructura del proyecto

```text
StudyPlanet/
├── index.html
├── style.css
├── script.js
├── supabase_schema.sql
├── migracion_borrar_cuenta.sql
├── LEEME.txt
└── index.ts
```

## 🎯 Objetivo

StudyPlanet es un proyecto en evolución cuyo propósito es facilitar la organización académica y reunir en una sola aplicación herramientas para gestionar el día a día de los estudios.

---

**StudyPlanet** · Organiza tus estudios, sigue tu progreso y planifica tus objetivos.
