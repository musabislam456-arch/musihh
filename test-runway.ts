import dotenv from 'dotenv';
import RunwayML from '@runwayml/sdk';
dotenv.config({ override: true });

async function test() {
  console.log("Runway_API_KEY:", process.env.Runway_API_KEY);
  try {
    const client = new RunwayML({ apiKey: process.env.Runway_API_KEY });
    const task = await client.imageToVideo.create({
      model: 'gen3a_turbo',
      promptText: "A test prompt",
      promptImage: "https://picsum.photos/1280/720"
    });
    console.log("Task created:", task.id);
  } catch (e: any) {
    console.error("Error:", e.message);
  }
}
test();
