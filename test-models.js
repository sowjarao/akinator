import { GoogleGenerativeAI } from "@google/generative-ai";
import dotenv from "dotenv";

dotenv.config();

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// List of possible model names to try
const modelNames = [
  "gemini-2.0-flash-exp",
  "gemini-1.5-flash",
  "gemini-1.5-flash-latest",
  "gemini-1.5-pro",
  "gemini-1.5-pro-latest",
  "gemini-pro",
  "gemini-pro-vision",
  "models/gemini-pro",
  "models/gemini-1.5-flash",
  "models/gemini-1.5-pro",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite"
];

async function testModels() {
  console.log("🔍 Testing available models with your API key...\n");
  
  for (const modelName of modelNames) {
    try {
      console.log(`Testing: ${modelName}...`);
      const model = genAI.getGenerativeModel({ model: modelName });
      
      // Try a simple generation
      const result = await model.generateContent("Say 'test' if you can hear me");
      const response = await result.response;
      const text = response.text();
      
      console.log(`✅ SUCCESS! Model "${modelName}" works!`);
      console.log(`   Response: ${text.substring(0, 50)}...\n`);
      console.log(`\n🎉 Use this model in your server.js: "${modelName}"\n`);
      return modelName;
      
    } catch (error) {
      console.log(`❌ Failed: ${error.message.substring(0, 80)}...\n`);
    }
  }
  
  console.log("\n⚠️ None of the models worked!");
  console.log("\nPossible issues:");
  console.log("1. Invalid API key - Get a new one at: https://aistudio.google.com/app/apikey");
  console.log("2. Gemini API not enabled for your project");
  console.log("3. Region restrictions");
  console.log("4. API key permissions issue");
}

testModels();

// Made with Bob
