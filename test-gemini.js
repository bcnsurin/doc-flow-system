import { GoogleGenerativeAI } from '@google/generative-ai';
import dotenv from 'dotenv';
dotenv.config();

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

async function run() {
  try {
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
    const result = await model.generateContent("Hello");
    console.log("Success:", result.response.text());
  } catch (e) {
    console.error("Error generating content:", e.message);
    try {
      console.log("Let's try 1.5-pro");
      const modelPro = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
      const resultPro = await modelPro.generateContent("Hello");
      console.log("Success Pro:", resultPro.response.text());
    } catch (e2) {
      console.error("Error with Pro:", e2.message);
    }
  }
}
run();
