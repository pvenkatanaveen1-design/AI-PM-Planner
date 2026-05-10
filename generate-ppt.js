const pptxgen = require('pptxgenjs');

// Create a new Presentation
const pptx = new pptxgen();

pptx.author = 'AI Assistant';
pptx.company = 'AI PM Planner';
pptx.title = 'AI PM Planner Overview';
pptx.layout = 'LAYOUT_16x9';

// Slide 1: Title Slide
let slide1 = pptx.addSlide();
slide1.background = { color: '0A192F' }; // Dark blue background matching the app
slide1.addText('AI PM PLANNER', { 
    x: 0, y: 2.0, w: '100%', h: 1.5, 
    fontSize: 54, bold: true, align: 'center', color: '00E5FF' 
});
slide1.addText('The All-in-One AI Workspace for Product Managers & Professionals', { 
    x: 0, y: 3.5, w: '100%', h: 1, 
    fontSize: 24, align: 'center', color: 'FFFFFF' 
});

// Slide 2: The Problem
let slide2 = pptx.addSlide();
slide2.addText('The Problem We Solve', { x: 0.5, y: 0.5, w: 9, h: 1, fontSize: 36, bold: true, color: '0A192F' });
slide2.addText([
    { text: 'Tool Fragmentation:', options: { bold: true } },
    { text: ' Professionals jump between task managers, AI chatbots, document readers, and diagramming tools, losing context and time.', options: { breakLine: true } },
    { text: 'Generic AI Responses:', options: { bold: true } },
    { text: ' Standard AI lacks context about your specific project documents and initiatives.', options: { breakLine: true } },
    { text: 'Manual Workflow Planning:', options: { bold: true } },
    { text: ' Breaking down complex projects into actionable steps is tedious and time-consuming.', options: { breakLine: true } },
    { text: 'Privacy & Data Lock-in:', options: { bold: true } },
    { text: ' Cloud AI tools trap your data and charge high monthly subscriptions.' }
], { x: 0.5, y: 1.8, w: 9, h: 4, fontSize: 22, bullet: { type: 'bullet' }, color: '333333', lineSpacing: 35 });

// Slide 3: The Solution
let slide3 = pptx.addSlide();
slide3.addText('The Solution: AI PM Planner', { x: 0.5, y: 0.5, w: 9, h: 1, fontSize: 36, bold: true, color: '0A192F' });
slide3.addText([
    { text: 'A unified, local-first application that integrates everything you need:' },
    { text: 'Advanced Task Management (Boards, Subtasks, Focus Sessions)' },
    { text: 'AI-Powered PM Workspace (Research, Case Studies, Prioritization)' },
    { text: 'Document Q&A (Strict RAG on your own uploaded files)' },
    { text: 'Visual Workflow Studio (n8n-style node-based planning)' },
    { text: 'Bring-Your-Own-Key (BYOK) privacy and complete data exportability.' }
], { x: 0.5, y: 1.8, w: 9, h: 4, fontSize: 22, bullet: { type: 'bullet' }, color: '333333', lineSpacing: 35 });

// Slide 4: Key Feature - PM Workspace
let slide4 = pptx.addSlide();
slide4.addText('Feature Spotlight: PM Workspace', { x: 0.5, y: 0.5, w: 9, h: 1, fontSize: 36, bold: true, color: '0A192F' });
slide4.addText([
    { text: 'Deep Research:', options: { bold: true } },
    { text: ' Generate case studies and prioritization frameworks instantly.', options: { breakLine: true } },
    { text: 'Document Q&A (RAG):', options: { bold: true } },
    { text: ' Upload .txt, .md, .pdf, or .docx files and ask questions directly against them.', options: { breakLine: true } },
    { text: 'Strict Mode:', options: { bold: true } },
    { text: ' Force the AI to answer ONLY using the uploaded document context, preventing hallucinations.', options: { breakLine: true } },
    { text: 'Export Anywhere:', options: { bold: true } },
    { text: ' Export research and Q&A directly to PDF or Word documents.' }
], { x: 0.5, y: 1.8, w: 9, h: 4, fontSize: 22, bullet: { type: 'bullet' }, color: '333333', lineSpacing: 35 });

// Slide 5: Key Feature - Workflow Studio
let slide5 = pptx.addSlide();
slide5.addText('Feature Spotlight: Workflow Studio', { x: 0.5, y: 0.5, w: 9, h: 1, fontSize: 36, bold: true, color: '0A192F' });
slide5.addText([
    { text: 'Visual Builder:', options: { bold: true } },
    { text: ' n8n-style draggable cards and arrows for project planning.', options: { breakLine: true } },
    { text: 'AI Generation:', options: { bold: true } },
    { text: ' Describe your goal, and AI generates the step-by-step workflow nodes automatically.', options: { breakLine: true } },
    { text: 'Customization:', options: { bold: true } },
    { text: ' Add manual steps, link dependencies, and arrange cards on an infinite canvas.', options: { breakLine: true } },
    { text: 'Actionable:', options: { bold: true } },
    { text: ' Push workflow nodes directly to your Task Board.' }
], { x: 0.5, y: 1.8, w: 9, h: 4, fontSize: 22, bullet: { type: 'bullet' }, color: '333333', lineSpacing: 35 });

// Slide 6: How to Use It
let slide6 = pptx.addSlide();
slide6.addText('How to Use the App', { x: 0.5, y: 0.5, w: 9, h: 1, fontSize: 36, bold: true, color: '0A192F' });
slide6.addText([
    { text: '1. Setup:', options: { bold: true } },
    { text: ' Enter your own API Key in Settings (Bring Your Own Key).', options: { breakLine: true } },
    { text: '2. Plan:', options: { bold: true } },
    { text: ' Use the AI Assistant to generate a Workflow or PM Research.', options: { breakLine: true } },
    { text: '3. Analyze:', options: { bold: true } },
    { text: ' Upload project documents and use the Q&A feature to extract insights.', options: { breakLine: true } },
    { text: '4. Execute:', options: { bold: true } },
    { text: ' Move generated steps to the All Tasks board.', options: { breakLine: true } },
    { text: '5. Focus:', options: { bold: true } },
    { text: ' Use the built-in Focus Sessions timer to complete tasks without distraction.' }
], { x: 0.5, y: 1.8, w: 9, h: 4, fontSize: 22, color: '333333', lineSpacing: 35 });

// Slide 7: Conclusion
let slide7 = pptx.addSlide();
slide7.addText('Why Choose AI PM Planner?', { x: 0.5, y: 0.5, w: 9, h: 1, fontSize: 36, bold: true, color: '0A192F' });
slide7.addText([
    { text: 'Complete Data Control:', options: { bold: true } },
    { text: ' Runs locally, exports to standard formats (PDF, Word, JSON).', options: { breakLine: true } },
    { text: 'Cost-Effective:', options: { bold: true } },
    { text: ' No monthly SaaS fees, just pay for the API calls you use.', options: { breakLine: true } },
    { text: 'Holistic Approach:', options: { bold: true } },
    { text: ' Combines work (PM, Workflows) with life (Study Mode, Food Planner).', options: { breakLine: true } },
    { text: 'Gamified Productivity:', options: { bold: true } },
    { text: ' Track streaks, focus hours, and tasks completed daily.' }
], { x: 0.5, y: 1.8, w: 9, h: 4, fontSize: 22, bullet: { type: 'bullet' }, color: '333333', lineSpacing: 35 });

// Save the Presentation
pptx.writeFile({ fileName: 'AI_PM_Planner_Presentation.pptx' }).then(fileName => {
    console.log('Created presentation: ' + fileName);
});
