import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import RunwayML from '@runwayml/sdk';

// Override environment variables with the ones from .env file
// This fixes the issue if the keys in the AI Studio Secrets panel are malformed
dotenv.config({ override: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: '50mb' }));

  // API Routes
  app.post('/api/chat', async (req, res) => {
    const { message } = req.body;
    try {
      if (!process.env.OPENROUTER_API_KEY) {
        return res.status(400).json({ error: 'OPENROUTER_API_KEY is missing in .env file.' });
      }

      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "qwen/qwen-2.5-72b-instruct",
          messages: [{ role: "user", content: message }]
        })
      });
      
      const data = await response.json();
      if (data.error) throw new Error(data.error.message);
      
      res.json({ response: data.choices[0].message.content });
    } catch (error: any) {
      console.error("Chat Error:", error);
      res.status(500).json({ error: error.message || 'Failed to connect to OpenRouter' });
    }
  });

  app.post('/api/image', async (req, res) => {
    const { prompt } = req.body;
    try {
      // Using Pollinations AI for free, high-quality image generation (no API key needed)
      // This ensures the image feature works out of the box.
      const imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1280&height=720&nologo=true`;
      res.json({ imageUrl, prompt });
    } catch (error) {
      res.status(500).json({ error: 'Failed to generate image' });
    }
  });

  app.post('/api/video', async (req, res) => {
    const { prompt, promptImage } = req.body;
    try {
      if (!process.env.Runway_API_KEY) {
        return res.status(400).json({ error: 'Runway_API_KEY is missing in .env file.' });
      }
      if (!promptImage) {
        return res.status(400).json({ error: 'An image is required for the gen3a_turbo model.' });
      }

      const client = new RunwayML({ apiKey: process.env.Runway_API_KEY });
      
      // Create Runway Task
      const task = await client.imageToVideo.create({
        model: 'gen3a_turbo',
        promptText: prompt,
        promptImage: promptImage
      });

      // Poll for completion (up to ~2 minutes)
      let videoUrl = null;
      for (let i = 0; i < 60; i++) { 
        await new Promise(resolve => setTimeout(resolve, 2000));
        const taskStatus = await client.tasks.retrieve(task.id);
        
        if (taskStatus.status === 'SUCCEEDED') {
          videoUrl = taskStatus.output?.[0];
          break;
        } else if (taskStatus.status === 'FAILED') {
          throw new Error("Runway generation failed: " + JSON.stringify(taskStatus));
        }
      }

      if (!videoUrl) throw new Error("Video generation timed out.");

      res.json({ videoUrl, prompt });
    } catch (error: any) {
      console.error("Video Error:", error);
      res.status(500).json({ error: error.message || 'Failed to generate video' });
    }
  });

  app.post('/api/tools', async (req, res) => {
    const { toolId, input } = req.body;
    
    let userPrompt = "";
    switch (toolId) {
      case 'title-generator': userPrompt = `Generate 10 catchy, high-CTR YouTube titles for: ${input}. Number them 1 to 10.`; break;
      case 'seo-description': userPrompt = `Write a full SEO-optimized YouTube video description for: ${input}. Include timestamps placeholder and call to actions.`; break;
      case 'hashtag-generator': userPrompt = `Generate 20 trending YouTube hashtags for: ${input}. Space separated.`; break;
      case 'keyword-generator': userPrompt = `Generate a list of 15 long-tail keywords for YouTube SEO about: ${input}. Comma separated.`; break;
      case 'thumbnail-prompt': userPrompt = `Write a highly detailed prompt for an AI image generator to create a YouTube thumbnail for: ${input}.`; break;
      case 'trending-topic': userPrompt = `List 5 trending video ideas or angles related to: ${input}.`; break;
      case 'script-writer': userPrompt = `Write a short, engaging YouTube video script about: ${input}. Include [Intro], [Body], and [Outro].`; break;
      case 'shorts-seo': userPrompt = `Write an optimized title and description with hashtags for a YouTube Short about: ${input}.`; break;
      case 'long-video-seo': userPrompt = `Provide a complete SEO package (Title, Description, Tags) for a long YouTube video about: ${input}.`; break;
      case 'video-idea': userPrompt = `Brainstorm 5 unique, high-retention YouTube video ideas about: ${input}.`; break;
      default: userPrompt = `Generate YouTube content for: ${input}`;
    }

    try {
      if (!process.env.OPENROUTER_API_KEY) {
        return res.status(400).json({ error: 'OPENROUTER_API_KEY is missing in .env file.' });
      }

      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "qwen/qwen-2.5-72b-instruct",
          messages: [
            { role: "system", content: "You are an expert YouTube SEO and content strategist. Provide clear, direct answers without unnecessary conversational filler." },
            { role: "user", content: userPrompt }
          ]
        })
      });
      
      const data = await response.json();
      if (data.error) throw new Error(data.error.message);
      
      res.json({ Output: data.choices[0].message.content });
    } catch (error: any) {
      console.error("Tools Error:", error);
      res.status(500).json({ error: error.message || 'Failed to generate tool output' });
    }
  });

  // Simple in-memory storage for comments (placeholder)
  const comments: any[] = [];

  app.post('/api/comment', (req, res) => {
    const { text, user } = req.body;
    const comment = { id: Date.now(), text, user, date: new Date().toISOString() };
    comments.push(comment);
    res.json(comment);
  });

  app.get('/api/comments', (req, res) => {
    res.json(comments);
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, '..', 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
