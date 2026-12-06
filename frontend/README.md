
# RootWave AI – Frontend

RootWave AI is a web-based incident investigation console built with React, Vite, and Tailwind CSS. It connects with the FastAPI backend to manage incidents, review supporting evidence, and run the investigation workflow.

## Prerequisites

- Node.js 20 or later
- npm
- RootWave AI backend running locally

## Run Locally

Install the project dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open the application at:

```text
http://localhost:5173
```

Make sure the backend is running at:

```text
http://localhost:8000
```

## Production Build

Create a production build:

```bash
npm run build
```

Preview the production build locally:

```bash
npm run preview
```

## Demo Workflow

1. Start the FastAPI backend.
2. Open the frontend and go to the Incidents page.
3. Click **New Incident** and enter the incident details.
4. Open the incident and go to the **Evidence** tab.
5. Upload the relevant log or telemetry files.
6. Open the **Pipeline** tab and start the investigation.
7. Open the **State** tab to view the saved investigation state.

## Technology Stack

- React
- Vite
- Tailwind CSS
- JavaScript
- FastAPI (Backend integration)
- LangGraph (Investigation workflow)
