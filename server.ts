import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { GoogleGenAI, Type } from "@google/genai";
import cors from "cors";
import multer from "multer";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");
import "dotenv/config";

const app = express();
app.use(express.json());
app.use(cors());
const PORT = 3000;

const upload = multer({ storage: multer.memoryStorage() });

app.post("/api/analyze-cv", upload.single("cv"), async (req, res) => {
  try {
    const file = req.file;
    const jobRole = req.body.jobRole || "General";

    if (!file) {
      return res.status(400).json({ error: "No CV file provided." });
    }

    let cvText = "";

    if (file.mimetype === "application/pdf") {
      const pdfData = await pdfParse(file.buffer);
      cvText = pdfData.text;
    } else if (file.mimetype === "text/plain") {
      cvText = file.buffer.toString("utf-8");
    } else {
      return res.status(400).json({ error: "Unsupported file type. Please upload a PDF or TXT file." });
    }

    if (!cvText.trim()) {
      return res.status(400).json({ error: "Could not extract text from the provided file." });
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      return res.status(500).json({ error: "Por favor, ELIMINA la variable GEMINI_API_KEY del panel de Secrets. AI Studio ya proporciona una clave automáticamente, pero la configuración manual la está bloqueando." });
    }

    const ai = new GoogleGenAI({ apiKey });

    const prompt = `
      You are an expert HR recruiter and career coach. Analyze the following CV text.
      The user is interested in the job role: "${jobRole}".
      
      CV Text:
      """
      ${cvText.substring(0, 15000)}
      """
      
      Extract and generate the following information:
      1. A list of technical and soft skills.
      2. A brief list of work experience (company, role, duration).
      3. A professional summary (3-4 sentences).
      4. 3-5 suitable job positions based on the CV.
      5. A compatibility score (0-100) for the target job role "${jobRole}".
      6. 3-5 actionable suggestions to improve the CV for the target role.
    `;

    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            skills: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "List of extracted skills"
            },
            workExperience: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  company: { type: Type.STRING },
                  role: { type: Type.STRING },
                  duration: { type: Type.STRING }
                }
              },
              description: "List of work experiences"
            },
            professionalSummary: {
              type: Type.STRING,
              description: "A professional summary of the candidate"
            },
            suitablePositions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Suggested job positions"
            },
            compatibilityScore: {
              type: Type.NUMBER,
              description: "Compatibility score from 0 to 100"
            },
            improvementSuggestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Suggestions to improve the CV"
            }
          },
          required: ["skills", "workExperience", "professionalSummary", "suitablePositions", "compatibilityScore", "improvementSuggestions"]
        }
      }
    });

    const result = JSON.parse(response.text || "{}");
    res.json(result);

  } catch (error: any) {
    console.error("Error analyzing CV:", error);
    res.status(500).json({ error: error.message || "Error analyzing CV" });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
