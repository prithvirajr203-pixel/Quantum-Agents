
# Xexnaro Social Media Posting Agent

An AI-powered social media automation system built for **Xexnaro** that combines AI content generation, automated poster creation, human approval, and Instagram publishing.

## Overview

The Xexnaro Social Media Posting Agent automates the social media content workflow, from selecting a topic to preparing and publishing an Instagram post.

It combines a Node.js poster-generation application with an n8n automation workflow and Google Colab-powered image generation.

## Key Features

- **AI Topic Generation:** Generates relevant social media topics based on Xexnaro's services and knowledge base.
- **AI Content Writing:** Creates engaging captions and post content.
- **Hashtag Generation:** Produces relevant hashtags for each post.
- **Automated Poster Generation:** Creates Instagram-ready posters in 1080 × 1350 resolution.
- **AI Background Generation:** Uses Google Colab for AI-generated poster backgrounds.
- **Human Approval:** Provides an approval step before Instagram publishing.
- **Instagram Integration:** Includes an Instagram Graph API publishing workflow.
- **Multiple Design Styles:** Supports different visual styles, fonts, layouts, and colour palettes.

## System Architecture

1. Scheduled trigger starts the automation.
2. AI generates a topic using the Xexnaro knowledge base.
3. AI writes the post caption and content.
4. Hashtags are generated.
5. The Node.js application generates the poster.
6. The poster is uploaded to ImgBB to obtain a public image URL.
7. The generated post is sent for human approval.
8. Approved posts proceed to Instagram publishing through the Instagram Graph API.

## Technology Stack

- **Backend:** Node.js, Express.js
- **AI:** Groq / LLM integration
- **Automation:** n8n
- **Image Generation:** Google Colab, Stable Diffusion XL
- **Instagram Integration:** Instagram Graph API
- **Image Hosting:** ImgBB
- **Frontend:** HTML, CSS, JavaScript

## Project Structure

```text
01-Xexnaro-Social-Media-Agent/
├── assets/
├── colab/
├── data/
├── public/
├── sample-posters/
├── src/
├── workflows/
│   └── xexnaro-instagram-posting-workflow.json
├── .env.example
├── .gitignore
├── cli.js
├── package.json
├── package-lock.json
├── server.js
└── README.md
```

## Installation

### Requirements

- Node.js 18 or later
- npm
- n8n
- Google Colab account for the optional AI background-generation service
- Required AI and Instagram API credentials


```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy the example environment file:

**Windows:**
```cmd
copy .env.example .env
```

**Linux / macOS:**
```bash
cp .env.example .env
```

Configure the required values in `.env`. Never commit your actual `.env` file or API credentials.

### 4. Start the application

```bash
npm start
```

The local application runs at:

`http://localhost:3002`

## API

The application includes an endpoint for generating the next poster:

```text
GET /api/next
```

Example:

```text
GET /api/next?ext=jpg
```

The response supports generated image data, captions, hashtags, and design information.

## Google Colab Setup

1. Open `colab/Xexnaro_Colab_Server.ipynb` in Google Colab.
2. Run the notebook cells.
3. Start the Colab image-generation server.
4. Configure the resulting server URL in the local `.env` file using `AI_URL`.
5. Configure `AI_TOKEN` if authentication is enabled.

## n8n Workflow

Import the workflow file:

`workflows/xexnaro-instagram-posting-workflow.json`

Configure the required credentials and integrations inside n8n before executing it.

The workflow includes topic generation, content writing, poster generation, image hosting, human approval, and Instagram publishing steps.

**Note:** The workflow configuration is included in this repository. Live Instagram publishing depends on valid credentials, account permissions, and successful execution of the workflow.

## Sample Posters

The `sample-posters/` directory contains example designs created for Xexnaro's services, including SEO, Google Ads, social media, web development, branding, and content marketing.

## Developer

**Prithiviraj R**


---

*An AI-powered social media automation project developed for Xexnaro.*