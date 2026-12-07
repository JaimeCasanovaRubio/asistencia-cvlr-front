# Asistencia CVLR — Frontend

Aplicación web para los entrenadores del club de vóley. Consume la API [AsistenciaCVLRPython](https://github.com/JaimeCasanovaRubio/AsistenciaCVLRPython), donde está la lógica de negocio, la autenticación y el asistente IA.

**Demo:** https://jaimecasanovarubio.github.io/asistencia-cvlr-front/

## Pantallas

- **Login** de entrenadores (JWT).
- **Asistente del equipo**: preguntas en lenguaje natural sobre los jugadores, con las notas usadas como fuentes.
- **Entrenos**: generación de sesiones de entreno en streaming.
- **Escaneo de ejercicios** desde una foto.

## Tecnologías

React 19 · TypeScript · Vite · Tailwind CSS · React Router · Axios

## Desarrollo

```bash
npm install
npm run dev
```

El despliegue en GitHub Pages se hace automáticamente con GitHub Actions (`.github/workflows/deploy.yml`).
