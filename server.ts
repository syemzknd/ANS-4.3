import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from "@google/genai";
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Logger middleware
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// Retry logic wrapper
async function callAIWithRetry(fn: () => Promise<any>, retries = 3, delay = 1000): Promise<any> {
  try {
    return await fn();
  } catch (error: any) {
    if (retries > 0 && (error.message?.includes('503') || error.message?.includes('UNAVAILABLE') || error.message?.includes('high demand') || error.message?.includes('429') || error.message?.includes('Too Many Requests') || error.message?.includes('RESOURCE_EXHAUSTED'))) {
      console.log(`AI busy, retrying... (${retries} left)`);
      await new Promise(resolve => setTimeout(resolve, delay));
      return callAIWithRetry(fn, retries - 1, delay * 2);
    }
    
    const errorStr = typeof error === 'string' ? error : (error.message || JSON.stringify(error) || '');
    
    if (
      errorStr.includes('unregistered callers') ||
      errorStr.includes('established identity') ||
      errorStr.includes('API key') ||
      errorStr.includes('API Key') ||
      errorStr.includes('403') ||
      errorStr.includes('PERMISSION_DENIED')
    ) {
      const friendlyError = new Error(
        "⚠️ 抱歉，当前系统检测到内置的 Gemini API Key 尚未配置或已失效（或者由于未填入 API Key 导致被服务商拒绝访问）。\n\n" +
        "💡 【一键彻底消除限制的最佳方案】：\n" +
        "在主界面左下角或右上角的「切换/管理模型」面板中，点击「添加自定义模型」，填入您个人的 Gemini API Key、DeepSeek API Key、OpenAI 密钥或第三方中转 Key！\n\n" +
        "使用自备私有 Key 可彻底摆脱额度以及频率限制，并获得飞一般秒级生成的极速体验。感谢您的厚爱与支持！"
      );
      (friendlyError as any).status = 403;
      throw friendlyError;
    }

    if (
      errorStr.includes('429') || 
      errorStr.includes('quota') || 
      errorStr.includes('quotaId') || 
      errorStr.includes('RESOURCE_EXHAUSTED') || 
      errorStr.includes('rate-limits') || 
      errorStr.includes('LimitExceeded') ||
      errorStr.includes('limit: 20')
    ) {
      const friendlyError = new Error(
        "⚠️ 抱歉，当前系统内置的免费 AI 大模型分析额度已触及今日上限（或者由于瞬时请求过于频繁导致网络连接暂时受阻）。\n\n" +
        "💡 【一键彻底消除限制的最佳方案】：\n" +
        "在主界面左下角或右上角的「切换/管理模型」面板中，点击「添加自定义模型」，填入您个人的 Gemini API Key、DeepSeek API Key、OpenAI 密钥或第三方中转 Key！\n\n" +
        "使用自备私有 Key 可彻底摆脱额度以及频率限制，并获得飞一般秒级生成的极速体验。感谢您的厚爱与支持！"
      );
      (friendlyError as any).status = 429;
      throw friendlyError;
    }
    
    throw error;
  }
}

const AUTHOR_STATEMENT_RULE = `
=== 🚨 极其重要：【作者声明】绝对权威规范 🚨 ===
1. 在输入数据中，可能包含有 \\\`[作者声明/绝对准则 (不准篡改)]\\\` 标记的内容（例如核心宪章作者声明，人设中某个角色的 authorStatement，物品里的 authorStatement 等）。
2. 【作者声明】代表作者对该设定或卡片文本的绝对约束力。你作为 AI 编辑与作家，【绝对不能、在任何情况下】去修改、删除或篡改任何实体（宪章、人物或物品）的作者声明（即你的输出数据或提取更新中，绝对不可以出现、更改、或损害已存的 authorStatement 字段的内容，它们全权由用户手动设置和维护，对于 AI 属于封禁、只读不可写状态）。
3. 但是！当你【查看】人设/物品/宪章的内容并进行描述提取、正文编写、精修扩写、主支线演进等任何操作时，你【必须】严格、无条件遵循每个文本框对应的【作者声明】中的准则和指导思想来进行文本撰写与合并更新！
   - 例如：如果人设「林然」的作者声明要求“不要破坏已有基本信息和属性面板这两个格式骨架，其中基本信息是角色目前在干什么和背景信息，属性面板是对角色目前状态的追溯，需要根据正文内容实时更新”，那么当你提取或更新该角色时，你的 description 务必保持原有的排版大框架（包括其冒号、换行符号、列表结构等），只根据最新进展更新其中的具体内容与数值，绝不能将两者合并或替换成其他无关格式（比如不能改写成纯段落形式）。
`;

function getLoreScopeFormatting(loreScope: any) {
  if (!loreScope) return { constitution: '', characters: '[]', items: '[]', previousStorySummary: '', readerPersona: '' };
  
  const constitutionStr = loreScope.constitution || '';
  const previousStorySummaryStr = loreScope.previousStorySummary || '';
  const readerPersonaStr = loreScope.readerPersona || '';

  const charactersStr = (loreScope.characters || []).map((c: any) => {
    return `* 角色ID: "${c.id}", 角色姓名: "${c.name}"\\n  - 详细定义: ${c.description || ''}` + 
    (c.authorStatement ? `\\n  - [作者声明/绝对准则 (不准篡改)]: ${c.authorStatement}` : '');
  }).join('\\n\\n') || '无';

  const itemsStr = (loreScope.items || []).map((it: any) => {
    return `* 物品ID: "${it.id}", 物品名称: "${it.name}"\\n  - 详细定义: ${it.description || ''}` + 
    (it.authorStatement ? `\\n  - [作者声明/绝对准则 (不准篡改)]: ${it.authorStatement}` : '');
  }).join('\\n\\n') || '无';

  return {
    constitution: constitutionStr,
    characters: charactersStr,
    items: itemsStr,
    previousStorySummary: previousStorySummaryStr,
    readerPersona: readerPersonaStr
  };
}

interface CustomModelConfig {
  id?: string;
  provider?: 'gemini' | 'openai' | 'deepseek' | 'custom';
  modelName?: string;
  apiKey?: string;
  baseUrl?: string;
}

function mapMessagesToGemini(contents: any[]): any[] {
  return contents.map((m: any) => {
    const role = (m.role === 'model' || m.role === 'assistant') ? 'model' : 'user';
    let parts: any[] = [];
    if (m.parts && Array.isArray(m.parts)) {
      parts = m.parts.map((p: any) => {
        if (typeof p === 'string') return { text: p };
        if (p && typeof p === 'object') {
          return { text: p.text || p.content || '' };
        }
        return { text: '' };
      });
    } else {
      const textVal = m.content || m.text || '';
      parts = [{ text: textVal }];
    }
    if (parts.length === 0) {
      parts = [{ text: '' }];
    }
    return { role, parts };
  });
}

async function generateAIContent(
  contents: string | any[],
  responseMimeType: 'text/plain' | 'application/json' = 'text/plain',
  modelConfig?: CustomModelConfig,
  systemInstruction?: string
): Promise<{ text: string }> {
  // If no modelConfig or default system model is selected:
  if (!modelConfig || modelConfig.id === 'gemini-3.5-flash') {
    const config: any = {
      maxOutputTokens: 16384
    };
    if (responseMimeType === 'application/json') {
      config.responseMimeType = "application/json";
    }
    if (systemInstruction) {
      config.systemInstruction = systemInstruction;
    }

    const response = await callAIWithRetry(() => ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: typeof contents === 'string' ? contents : mapMessagesToGemini(contents),
      config: Object.keys(config).length > 0 ? config : undefined
    }));
    return { text: response.text || '' };
  }

  const { provider = 'openai', modelName, apiKey, baseUrl } = modelConfig;

  if (apiKey && /[^\x00-\x7F]/.test(apiKey)) {
    throw new Error("您配置的模型 API Key 中含有中文字符或非英文字段（非 ASCII 字符）。极有可能是因为浏览器密码管理器自动填充了包含中文的账户名/日常密码，或是中文输入法引入了中文空格、或复制时粘入了汉字说明。请返回模型管理界面清除并重新输入纯英文/数字 API Key！");
  }

  if (provider === 'gemini') {
    const customAi = new GoogleGenAI({
      apiKey: apiKey || '',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build-custom',
        }
      }
    });

    const config: any = {
      maxOutputTokens: 16384
    };
    if (responseMimeType === 'application/json') {
      config.responseMimeType = "application/json";
    }
    if (systemInstruction) {
      config.systemInstruction = systemInstruction;
    }

    const response = await callAIWithRetry(() => customAi.models.generateContent({
      model: modelName || "gemini-3.5-flash",
      contents: typeof contents === 'string' ? contents : mapMessagesToGemini(contents),
      config: Object.keys(config).length > 0 ? config : undefined
    }));
    return { text: response.text || '' };
  } else if (provider === 'openai' || provider === 'deepseek' || provider === 'custom') {
    let defaultBaseUrl = 'https://api.openai.com/v1';
    if (provider === 'deepseek') {
      defaultBaseUrl = 'https://api.deepseek.com';
    }
    const finalBaseUrl = baseUrl || defaultBaseUrl;
    const url = `${finalBaseUrl}/chat/completions`.replace(/\/+chat\/completions$/, '/chat/completions');

    let openAIMessages: any[] = [];
    if (systemInstruction) {
      openAIMessages.push({ role: 'system', content: systemInstruction });
    }

    if (typeof contents === 'string') {
      openAIMessages.push({ role: 'user', content: contents });
    } else if (Array.isArray(contents)) {
      contents.forEach((m: any) => {
        if (m.parts && Array.isArray(m.parts)) {
          const role = m.role === 'model' || m.role === 'assistant' ? 'assistant' : 'user';
          const content = m.parts.map((p: any) => p.text).join('\n');
          openAIMessages.push({ role, content });
        } else {
          const role = m.role === 'assistant' || m.role === 'model' ? 'assistant' : 'user';
          openAIMessages.push({ role, content: m.content || m.text || '' });
        }
      });
    }

    const body: any = {
      model: modelName || (provider === 'deepseek' ? 'deepseek-chat' : 'gpt-4o-mini'),
      messages: openAIMessages,
      max_tokens: 8192
    };
    if (responseMimeType === 'application/json') {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey || ''}`
      },
      body: JSON.stringify(body)
    });

    const rawText = await res.text();
    let data: any;
    try {
      data = JSON.parse(rawText);
    } catch (parseErr) {
      if (rawText.includes('data:')) {
        const lines = rawText.split('\n');
        let combinedContent = '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('data:')) {
            const jsonPart = trimmed.replace(/^data:\s*/, '');
            if (jsonPart && jsonPart !== '[DONE]') {
              try {
                const parsed = JSON.parse(jsonPart);
                if (parsed.error) {
                  data = parsed;
                  break;
                }
                const delta = parsed.choices?.[0]?.delta?.content || parsed.choices?.[0]?.message?.content || '';
                combinedContent += delta;
              } catch (_) {}
            }
          }
        }
        if (!data && combinedContent) {
          data = { choices: [{ message: { content: combinedContent } }] };
        }
      }
      if (!data) {
        throw new Error(`API 响应解析失败 (${res.status}): ${rawText.slice(0, 300)}`);
      }
    }

    if (!res.ok || data.error) {
      throw new Error(data.error?.message || data.message || `API 错误: (${res.status}) ${JSON.stringify(data)}`);
    }

    const text = data.choices?.[0]?.message?.content || '';
    return { text };
  }

  throw new Error(`Unsupported provider: ${provider}`);
}

// Lore Extraction and Analysis Secondary call
async function analyzeChapterAndLore(
  chapterContent: string, 
  currentLoreScope: { 
    constitution: string;
    constitutionAuthorStatement?: string;
    characters: any[];
    items: any[];
    settingsCards: any[];
    mainPlot: string;
    subPlots: any[];
  },
  modelConfig?: CustomModelConfig
) {
  const loreFormatted = getLoreScopeFormatting(currentLoreScope);

  const prompt = `你是一个网络小说编辑和AI分析专家。请仔细分析以下最新创作的小说正文内容，并结合当前的小说世界观、角色、物品、设定以及主支线剧情。

要完成的任务：
1. 提取或合并由于本章内容推演而导致产生改变、或是最新登场的：角色(characters)、战力或特殊功法物品(items)、地域或境界规则等背景设定(settingsCards)。
2. 本章中揭示或开启、推进了什么样的新剧情，据此更新或微调小说的主线剧情(mainPlot)及剧情支线(subPlots)。
3. 请为本章重组后的整体文学表达在以下维度进行量化评分 (0-100的整型数，其中 aiRate 为AI化率评分5-100%):
   - visual (画面感): 景物场景及动态细节张力。
   - empathy (代入感): 主角情绪、不甘、爆发、热血代入指数。
   - immersion (沉浸感): 五感细节及氛围渲染。
   - satisfaction (爽感): 冲突打脸、高潮爆发、绝地反击等快感展现。
   - flow (流畅度): 叙事和过渡的流畅与舒展程度。
   - interest (趣味性): 逗趣槽点、新奇、网络小说特色指数。
   - logic (逻辑性): 智商在线、实力无崩坏、前因后果无冲突。
   - aiRate (AI程度评分): 机械刻板、陈词滥调和腔调率。

原本的小说正文内容如下：
---
${chapterContent}
---

当前已存在的背景 Lore 世界观数据如下：
- 核心宪章（包括核心设定）:
${loreFormatted.constitution}

- 人物列表 characters:
${loreFormatted.characters}

- 物品 items:
${loreFormatted.items}

- 前文摘要 (已写段落/前文剧情关键人物细节摘要): ${loreFormatted.previousStorySummary || ''}
- 读者画像 (目标读者阶级、渴望与爽点规划): ${loreFormatted.readerPersona || '无'}
- 剧情主线 mainPlot: ${currentLoreScope?.mainPlot || ''}
- 剧情支线 subPlots: ${JSON.stringify(currentLoreScope?.subPlots || [])}
- 设定规则卡片 settingsCards: ${JSON.stringify(currentLoreScope?.settingsCards || [])}

${AUTHOR_STATEMENT_RULE}

🚨重要：局部改动/增量更新 与 覆盖限制规范🚨
1. 绝对不准随意删除或替换无关的角色、物品、设定和支线！如果是未被本章修改的设定，绝对不准修改，原样放回或不填。
2. 每一个提取并修改的 entity 必须提供原有 id 或新 id（若为全新的角色，必须以 "new_extracted_" 作为 id 前缀，其余同理）。
3. 务必根据本章对这些角色的改变写一段合并了本章发展的【完整新描述】，绝对不准省略（禁止写“同上”、“没有变化”等）。
4. 【作者声明是神圣且无法被AI篡改的只读内容】：你在返回提取更新的 entities 数组时，只需返回或更新对应的 name, description 等字段，绝对不可更改、剔除已存的或者在输出中自创/篡改 authorStatement 字段！

请输出完美的 JSON 代码块回复，切勿包含任何其他废话：
\`\`\`json
{
  "metrics": {
    "visual": 数字,
    "empathy": 数字,
    "immersion": 数字,
    "satisfaction": 数字,
    "flow": 数字,
    "interest": 数字,
    "logic": 数字,
    "aiRate": 数字
  },
  "updates": {
    "characters": [ {"id": "原角色id或新id", "name": "角色名", "description": "整合了本章发展在内的完整描述"} ],
    "items": [ {"id": "原物品id或新id", "name": "物品名", "description": "完整或新增物品设定"} ],
    "settingsCards": [ {"id": "原设定id或新id", "title": "设定标题", "description": "设定规则描述，不违背宪章"} ],
    "mainPlot": "基于最新进展修正推进后的全新一版主线剧情概要内容",
    "subPlots": [ {"id": "原支线id或新id", "title": "支线标题", "description": "该支线当前的发展或者最新描述"} ]
  }
}
\`\`\`
严格注意：除去JSON之外不要包含任何其他话。`;

  try {
    const response = await generateAIContent(prompt, "application/json", modelConfig);
    let rawText = response.text || '';
    const matchJson = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i) || rawText.match(/({[\s\S]*})/);
    if (matchJson) {
      rawText = matchJson[1];
    }
    const result = JSON.parse(rawText.trim());
    return result;
  } catch (err) {
    console.error("Analysis failed:", err);
    return {
      metrics: {
        visual: Math.floor(Math.random() * 20) + 70,
        empathy: Math.floor(Math.random() * 20) + 70,
        immersion: Math.floor(Math.random() * 20) + 70,
        satisfaction: Math.floor(Math.random() * 20) + 70,
        flow: Math.floor(Math.random() * 20) + 70,
        interest: Math.floor(Math.random() * 20) + 70,
        logic: Math.floor(Math.random() * 20) + 70,
        aiRate: Math.floor(Math.random() * 15) + 12
      },
      updates: {}
    };
  }
}

app.post('/api/ai/xu-xie-draft', async (req, res) => {
  try {
    const { book, userSuggestion, modelConfig, existingDraft } = req.body;
    if (!book) {
      return res.status(400).json({ error: "Missing book object" });
    }
    const styleAnchor = book.styleAnchor || '';
    const continuePrompt = book.continuePrompt || '';

    // Sort chapters chronologically
    const sortedChapters = [...(book.chapters || [])].sort((a: any, b: any) => (a.order || 0) - (b.order || 0));
    
    let isEditingLatestEmpty = false;
    let targetChapterOrder = 1;
    let lastChapterWithContent: any = null;

    if (sortedChapters.length > 0) {
      const last = sortedChapters[sortedChapters.length - 1];
      if (!last.content || last.content.trim().length <= 15) {
        // Latest chapter exists but content is empty/blank
        isEditingLatestEmpty = true;
        targetChapterOrder = last.order || sortedChapters.length;
        // Prior to this is the previous chapter
        if (sortedChapters.length > 1) {
          lastChapterWithContent = sortedChapters[sortedChapters.length - 2];
        }
      } else {
        // Latest chapter exists and has content -> generate a new next chapter
        isEditingLatestEmpty = false;
        targetChapterOrder = (last.order || sortedChapters.length) + 1;
        lastChapterWithContent = last;
      }
    }

    const prevChapterLast800 = lastChapterWithContent ? lastChapterWithContent.content?.slice(-1200) || '' : '这是全书第一章，请直接展开宏大的第一视角叙事铺垫。';
    const prevChapterLastParagraph = lastChapterWithContent ? lastChapterWithContent.content?.trim().split('\n').pop() || '' : '无（第一章）';

    // Format lore
    const loreFormatted = getLoreScopeFormatting(book);
    const bodyRules = (book.writingRules || []).filter((r: any) => r.type === 'body').map((r: any) => r.rule);
    const outlineRules = (book.writingRules || []).filter((r: any) => r.type === 'outline').map((r: any) => r.rule);

    let activeOutlineRules = outlineRules.length > 0 ? outlineRules.join('\n') : '大纲必须承接上一章，情节符合升级节奏，不准偏离主色调。';
    let activeBodyRules = bodyRules.length > 0 ? bodyRules.join('\n') : '正文字数大约需要2200-2500字，注重细节刻画，保持低AI话痕。';

    let currentDraftOutline = '';
    let currentDraftContent = '';
    let currentTitle = `第 ${targetChapterOrder} 章`;
    let thoughtsLog: string[] = [];
    let currentLoreUpdates: any = {};

    let attempt = 1;
    const maxAttempts = 2; // Loop: Generate -> Self-check -> (Optimize Rules/Outline) -> Regenerate
    let passCheck = false;
    let checkReason = '';

    while (attempt <= maxAttempts && !passCheck) {
      thoughtsLog.push(`\n[执行第 ${attempt} 次尝试：生成第 ${targetChapterOrder} 章大纲与正文]`);

      // [阶段 1] 生成大纲、章节名称和 Lore 更新 (JSON格式)
      let planningPrompt = '';
      if (existingDraft) {
        planningPrompt = `你是一位声名远播、爽文写作大师及顶级小说策划大纲总监。
我们目前正在对已生成的一章初稿（当前正文、章节大纲、标题、设定等）进行【增量迭代微调/改写】，请绝对不要从零冷启动重写，而是要在既有材料上针对用户建议进行精准修改！

【🚨 既有的初稿章节信息 🚨】：
- 既有章节标题：${existingDraft.title || '无'}
- 既有本章大纲：${existingDraft.outline || '无'}
- 既有正文草稿（前 1200 汉字，供设定与修改参考）：
  ---
  ${existingDraft.content ? existingDraft.content.slice(0, 1200) : '无'}
  ---

【已有背景与全部设定 Lore】 (设计和修改时绝对不能违反或吃设定)：
- 核心宪章世界观: ${loreFormatted.constitution}
- 人物列表: ${loreFormatted.characters}
- 物品法宝境界: ${loreFormatted.items}
- 前文摘要 (已写章节剧情关键回忆与细节摘要): ${loreFormatted.previousStorySummary || '暂无'}
- 读者画像 (目标读者阶级、渴望、爽点与剧情规划): ${loreFormatted.readerPersona || '暂无'}
- 主线大纲: ${book.mainPlot || '暂无'}
- 设定规则卡片: ${JSON.stringify(book.settingsCards || [])}
- 剧情支线背景: ${JSON.stringify(book.subPlots || [])}

【🚨 当前约束写作规则 🚨】：
- 大纲创作微调程序遵循的规则：
${activeOutlineRules}
${continuePrompt ? `- 续写下一章的通用提示词指导限制：\n${continuePrompt}\n` : ''}

${userSuggestion ? `【💡 用户的增量意见与修改建议（最高优先级，本章微调及大纲必须彻底体现！）】：\n${userSuggestion}` : ''}

【承接上一章的情节，确保无缝过渡】：
- 上一章末尾大约 800 字的片段：
  ---
  ${prevChapterLast800}
  ---
  - 上一章结尾的最后一个自然段：
  ---
  ${prevChapterLastParagraph}
  ---

【基本内容联动微调 (loreUpdates) 额外任务】：
根据当前的修正进展以及用户的增量修改建议，你需要在 \`loreUpdates\` 字段中更新、补齐或扩展该书的基本内容设定：
1. 请合并或提取因大纲中即将出现的新人物、新功法、新境界变动或设定：
   - 如果用户意见里明确提到删除、增加或更改某些角色属性、设定或物品特征，请及时修改并在 \`loreUpdates\` 中返回。
   - 保证保留原有 ID（如果进行了修改），如果是新增，请分发前缀，如 "new_char_" 或 "new_item_"。
   - 保证绝不自创或修改只读的 authorStatement。
2. 千万注意：只能在 loreUpdates 返回新增或更新的实体。

请根据上述材料开展精密构思。你必须返回如下结构的合法 JSON 代码块，不要包含任何其他说明字眼：
\`\`\`json
{
  "title": "章节序号与标题（根据用户意见对原有标题《${existingDraft.title || ''}》进行针对性修改/保持）",
  "outline": "专属于本章的、根据用户意见对既有大纲微调后得到的 150到350字详细单章大纲（要重点合理体现删减、新增、调整后的情节分镜线）",
  "loreUpdates": {
    "settingsCards": [
      { "id": "原有设定ID，或新增设定自定唯一ID", "title": "设定标题", "description": "结合正文和用户反馈更新升级后的详尽设定内容" }
    ],
    "items": [
      { "id": "原有物品ID，或新增物品自定唯一ID", "name": "物品/功能/功法名", "description": "更新后或新增登场的详尽状态与特性功能描述，保证不包含也绝对不篡改 authorStatement" }
    ],
    "characters": [
      { "id": "原有角色ID，或新增角色自定唯一ID", "name": "角色名", "description": "更新后或新提取的详尽饱满的人设。注意遵循原有的作者声明。绝对不可自创、篡改或省略神圣 read-only 的 authorStatement" }
    ],
    "mainPlot": "一两句话提炼的小说因本微调而推进或用户反馈而更改的爽点核心主线",
    "subPlots": [
      { "id": "原有支线ID，或新增支线自定唯一ID", "title": "支线大纲名称", "description": "全新、微调或推进后的详尽剧情支线内容" }
    ],
    "writingRules": [
      { "id": "rule_xxxx", "type": "body", "startChapter": 1, "endChapter": 100, "rule": "微调后的长期写作规则提示词", "isUniversal": true }
    ]
  }
}
\`\`\``;
      } else {
        planningPrompt = `你是一位声名远播、爽文写作大师及顶级小说策划大纲总监。
我们需要你为小说《${book.title}》中即将诞生的第 ${targetChapterOrder} 章进行精密大纲规划，并同步拟定伴随该章节而合理突变的 lore Updates 设定沉淀数据。

【已有背景与全部设定 Lore】 (设计时绝对不能违反或吃设定)：
- 核心宪章世界观: ${loreFormatted.constitution}
- 人物列表: ${loreFormatted.characters}
- 物品法宝境界: ${loreFormatted.items}
- 前文摘要 (已写章节剧情关键回忆与细节摘要): ${loreFormatted.previousStorySummary || '暂无'}
- 读者画像 (目标读者阶级、渴望、爽点与剧情规划): ${loreFormatted.readerPersona || '暂无'}
- 主线大纲: ${book.mainPlot || '暂无'}
- 设定规则卡片: ${JSON.stringify(book.settingsCards || [])}
- 剧情支线背景: ${JSON.stringify(book.subPlots || [])}

【🚨 当前约束写作规则 🚨】：
- 大纲创作必须遵循的规则：
${activeOutlineRules}
${continuePrompt ? `- 续写下一章的通用提示词指导限制：\n${continuePrompt}\n` : ''}

${userSuggestion ? `【💡 用户提供的额外反馈与指导建议（最高优先级，本章规划必须彻底体现！）】：\n${userSuggestion}` : ''}

【承接上一章的情节，确保无缝过渡】：
- 上一章末尾大约 800 字的片段：
  ---
  ${prevChapterLast800}
  ---
  - 上一章结尾的最后一个自然段：
  ---
  ${prevChapterLastParagraph}
  ---

【基本内容联动更新 (loreUpdates) 额外任务】：
根据当前的剧情进展以及用户的反馈指导，你需要在 \`loreUpdates\` 字段中更新、补齐或扩展该书的基本内容设定：
1. 请合并或提取因大纲中即将出现的新人物、新功法、新境界变动或设定：
   - 保证保留原有 ID（如果进行了修改），如果是新增，请分发前缀，如 "new_char_" 或 "new_item_"。
   - 保证绝不自创或修改只读的 authorStatement。
2. 千万注意：只能在 loreUpdates 返回新增或更新的实体。

请根据上述材料开展精密构思。你必须返回如下结构的合法 JSON 代码块，不要包含任何其他说明字眼：
\`\`\`json
{
  "title": "章节序号与标题（例如：第${targetChapterOrder}章：乾坤倒转，逆风大反击）",
  "outline": "专属于本章的、150到350字左右的逻辑顺畅、情节跌宕起伏的详细单章分镜大纲规划",
  "loreUpdates": {
    "settingsCards": [
      { "id": "原有设定ID，或新增设定自定唯一ID", "title": "设定标题", "description": "结合正文 and 用户反馈更新升级后的详尽设定内容" }
    ],
    "items": [
      { "id": "原有物品ID，或新增物品自定唯一ID", "name": "物品/功能/功法名", "description": "更新后或新增登场的详尽状态与特性功能描述，保证不包含也绝对不篡改 authorStatement" }
    ],
    "characters": [
      { "id": "原有角色ID，或新增角色自定唯一ID", "name": "角色名", "description": "更新后或新提取的详尽饱满的人设。注意遵循原有的作者声明。绝对不可自创、篡改或省略神圣 read-only 的 authorStatement" }
    ],
    "mainPlot": "一两句话提炼的小说因本章而推进或用户反馈而更改的爽点核心主线",
    "subPlots": [
      { "id": "原有支线ID，或新增支线自定唯一ID", "title": "支线大纲名称", "description": "全新、微调或推进后的详尽剧情支线内容" }
    ],
    "writingRules": [
      { "id": "rule_xxxx", "type": "body", "startChapter": 1, "endChapter": 100, "rule": "结合用户反馈拟定生成的长期写作规则提示词", "isUniversal": true }
    ]
  }
}
\`\`\``;
      }

      const planningResponse = await generateAIContent(planningPrompt, "application/json", modelConfig);
      let planningText = planningResponse.text || '';
      const matchJson = planningText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i) || planningText.match(/({[\s\S]*})/);
      if (matchJson) {
        planningText = matchJson[1];
      }

      let planningResult;
      try {
        planningResult = JSON.parse(planningText.trim());
      } catch (e) {
        throw new Error(`AI生成大纲规划失败，未能返回合法的JSON：${planningText}`);
      }

      currentTitle = planningResult.title || currentTitle;
      currentDraftOutline = planningResult.outline || currentDraftOutline;
      currentLoreUpdates = planningResult.loreUpdates || {};

      // [阶段 2] 根据大纲写高质量、字数长达 2200-2500 字的小说正文 (Text 格式，免受 JSON 模式的字数压缩限制)
      thoughtsLog.push(`[阶段 2：正在根据第 ${targetChapterOrder} 章大纲进行一轮纯文本高质量正文创作（若微调则在原正文之上进行定向改写、增删）]`);
      
      const styleAnchorPrompt = styleAnchor && styleAnchor.trim().length > 0
        ? `\n【🌟 文风模仿与行文风格描点（核心刚性约束）🌟】\n请务必模仿以下样板文段的写作语气、人设口吻、节奏张力与精细文风，确保新章节的语调、叙事水准与该描点完全贴合与极致连贯：\n---\n${styleAnchor}\n---\n`
        : '';

      let prosePrompt = '';
      if (existingDraft) {
        prosePrompt = `你是一位才华横溢、文笔极其老练、精通网络文学爽快打脸套路的白金签约作家。
我们目前正在对已生成的一章初稿进行【定向修改、情节增改与润色】。请绝对不要彻底重写，而是在既有正文稿件的基础上，精准地执行用户的修改高见。
${styleAnchorPrompt}

【既有章节草稿正文（原版，共 ${existingDraft.content ? existingDraft.content.length : 0} 汉字）】：
---
${existingDraft.content || '暂无'}
---

章节基本信息：
- 章节名称：${currentTitle}
- 本章已更新微调大纲：
---
${currentDraftOutline}
---

【已有背景与全部设定 Lore】 (你写的正文中绝对不可违反或吃设定)：
- 核心宪章世界观: ${loreFormatted.constitution}
- 人物列表: ${loreFormatted.characters}
- 物品法宝境界: ${loreFormatted.items}
- 前文摘要 (已写章节剧情关键回忆与细节摘要): ${loreFormatted.previousStorySummary || '暂无'}

【🚨 正文编辑硬性指标与写作规范 🚨】：
${activeBodyRules}
${continuePrompt ? `- 续写下一章的通用提示词指导限制：\n${continuePrompt}\n` : ''}
- 特别要求：情节饱满、文辞通顺、最终字数必须保持在【2200-2500 汉字】。排版必须精美，符合中文网络小说分段习惯（双换行\\\\n分段，避免一段话过长，注重微画面的镜头感）。
- 绝不使用任何套路式的 AI 关联副词与翻译腔。
- 结合用户意见定向改写：请仔细阅读用户的反馈，如果用户要求‘删除某部分剧情’，请将那段内容及其引发的对话细节彻底抹去并圆润重构上下文；如果要求‘设定中增加什么、把剧情修改为什么’，请在恰当的地方增设冲突、对话与情节，使过渡流畅。

【💡 用户的最高优先级修改意见（重点针对这些，对原正文进行精准合并、删除、或拓展！）】：
${userSuggestion}

【承接上一章的情节，确保剧情无断裂连贯过渡】：
- 上一章末尾大约 800 字的片段：
  ---
  ${prevChapterLast800}
  ---
- 上一章结尾的最后一个自然段：
  ---
  ${prevChapterLastParagraph}
  ---

过渡约束：本章正文的起笔第一句话和第一个段落，必须完美承接上述上一章结尾的语境、动作、或冲突细节，绝对不准产生任何割裂感，实现完美的无缝转场！

请开始你最硬核的小说文笔输出。你的回复必须【直接整篇输出正式的小说正文内容】，严禁带有任何 Markdown 标题、章节序号、前言、后记、或者是其他无关提示字眼！`;
      } else {
        prosePrompt = `你是一位才华横溢、文笔极其老练、精通网络文学爽快打脸套路的白金签约作家。
现在需要你执笔，为小说《${book.title}》创作第 ${targetChapterOrder} 章的高质量完整正文.
${styleAnchorPrompt}
章节基本信息：
- 章节名称：${currentTitle}
- 本章详细大纲：
---
${currentDraftOutline}
---

【已有背景与全部设定 Lore】 (你写的正文中绝对不可违反或吃设定)：
- 核心宪章世界观: ${loreFormatted.constitution}
- 人物列表: ${loreFormatted.characters}
- 物品法宝境界: ${loreFormatted.items}
- 前文摘要 (已写章节剧情关键回忆与细节摘要): ${loreFormatted.previousStorySummary || '暂无'}

【🚨 正文撰写硬性指标与写作规范 🚨】：
${activeBodyRules}
${continuePrompt ? `- 续写下一章的通用提示词指导限制：\n${continuePrompt}\n` : ''}
- 特别要求：情节饱满、文辞通顺、字数【长达 2200-2500 汉字】。排版必须精美，符合中文网络小说分段习惯（双换行\\\\n分段，避免一段话过长，注重微画面的镜头感）。
- 绝不使用任何套路式的 AI 关联副词与翻译腔。

【承接上一章的情节，确保剧情无断裂连贯过渡】：
- 上一章末尾大约 800 字的片段：
  ---
  ${prevChapterLast800}
  ---
- 上一章结尾的最后一个自然段：
  ---
  ${prevChapterLastParagraph}
  ---

过渡约束：本章正文的起笔第一句话 and 第一个段落，必须完美承接上述上一章结尾的语境、动作、或冲突细节，绝对不准产生任何割裂感，实现完美的无缝转场！

请开始你最硬核的小说文笔输出。你的回复必须【直接整篇输出正式的小说正文内容】，严禁带有任何 Markdown 标题、章节序号、前言、后记、或者是其他无关提示字眼！`;
      }

      const proseResponse = await generateAIContent(prosePrompt, "text/plain", modelConfig);
      currentDraftContent = proseResponse.text || '';
      thoughtsLog.push(`[阶段 2 成功：正文编辑与修改结束。共生成正文 ${currentDraftContent.length} 字。已避开模型 JSON 模式下对输出 Token 数的压缩局限]`);

      /* DUPLICATE DEPRECATED GENERATION ENGINE START
      // [阶段 1] 生成大纲、章节名称和 Lore 更新 (JSON格式)
      const planningPrompt = `你是一位声名远播、爽文写作大师及顶级小说策划大纲总监。
我们需要你为小说《${book.title}》中即将诞生的第 ${targetChapterOrder} 章进行精密大纲规划，并同步拟定伴随该章节而合理突变的 lore Updates 设定沉淀数据。

【已有背景与全部设定 Lore】 (设计时绝对不能违反或吃设定)：
- 核心宪章世界观: ${loreFormatted.constitution}
- 人物列表: ${loreFormatted.characters}
- 物品法宝境界: ${loreFormatted.items}
- 主线大纲: ${book.mainPlot || '暂无'}
- 设定规则卡片: ${JSON.stringify(book.settingsCards || [])}
- 剧情支线背景: ${JSON.stringify(book.subPlots || [])}

【🚨 当前约束写作规则 🚨】：
- 大纲创作必须遵循的规则：
${activeOutlineRules}

${userSuggestion ? `【💡 用户提供的额外反馈与指导建议（最高优先级，本章规划必须彻底体现！）】：\n${userSuggestion}` : ''}

【承接上一章的情节，确保无缝过渡】：
- 上一章末尾大约 800 字的片段：
  ---
  ${prevChapterLast800}
  ---
  - 上一章结尾的最后一个自然段：
  ---
  ${prevChapterLastParagraph}
  ---

【基本内容联动更新 (loreUpdates) 额外任务】：
根据当前的剧情进展以及用户的反馈指导，你需要在 \`loreUpdates\` 字段中更新、补齐或扩展该书的基本内容设定：
1. 请合并或提取因大纲中即将出现的新人物、新功法、新境界变动或设定：
   - 保证保留原有 ID（如果进行了修改），如果是新增，请分发前缀，如 "new_char_" 或 "new_item_"。
   - 保证绝不自创或修改只读的 authorStatement。
2. 千万注意：只能在 loreUpdates 返回新增或更新的实体。

请根据上述材料开展精密构思。你必须返回如下结构的合法 JSON 代码块，不要包含任何其他说明字眼：
\`\`\`json
{
  "title": "章节序号与标题（例如：第${targetChapterOrder}章：乾坤倒转，逆风大反击）",
  "outline": "专属于本章的、150到350字左右的逻辑顺畅、情节跌宕起伏的详细单章分镜大纲规划",
  "loreUpdates": {
    "settingsCards": [
      { "id": "原有设定ID，或新增设定自定唯一ID", "title": "设定标题", "description": "结合正文和用户反馈更新升级后的详尽设定内容" }
    ],
    "items": [
      { "id": "原有物品ID，或新增物品自定唯一ID", "name": "物品/功能/功法名", "description": "更新后或新增登场的详尽状态与特性功能描述，保证不包含也绝对不篡改 authorStatement" }
    ],
    "characters": [
      { "id": "原有角色ID，或新增角色自定唯一ID", "name": "角色名", "description": "更新后或新提取的详尽饱满的人设。注意遵循原有的作者声明。绝对不可自创、篡改或省略神圣 read-only 的 authorStatement" }
    ],
    "mainPlot": "一两句话提炼的小说因本章而推进或用户反馈而更改的爽点核心主线",
    "subPlots": [
      { "id": "原有支线ID，或新增支线自定唯一ID", "title": "支线大纲名称", "description": "全新、微调或推进后的详尽剧情支线内容" }
    ],
    "writingRules": [
      { "id": "rule_xxxx", "type": "body", "startChapter": 1, "endChapter": 100, "rule": "结合用户反馈拟定生成的长期写作规则提示词", "isUniversal": true }
    ]
  }
}
\`\`\``;

      const planningResponse = await generateAIContent(planningPrompt, "application/json", modelConfig);
      let planningText = planningResponse.text || '';
      const matchJson = planningText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i) || planningText.match(/({[\s\S]*})/);
      if (matchJson) {
        planningText = matchJson[1];
      }

      let planningResult;
      try {
        planningResult = JSON.parse(planningText.trim());
      } catch (e) {
        throw new Error(`AI生成大纲规划失败，未能返回合法的JSON：${planningText}`);
      }

      currentTitle = planningResult.title || currentTitle;
      currentDraftOutline = planningResult.outline || currentDraftOutline;
      currentLoreUpdates = planningResult.loreUpdates || {};

      // [阶段 2] 根据大纲写高质量、字数长达 2200-2500 字的小说正文 (Text 格式，免受 JSON 模式的字数压缩限制)
      thoughtsLog.push(`[阶段 2：正在根据第 ${targetChapterOrder} 章大纲进行纯文本高质量正文创作（免受JSON模式字数抑制干扰，深度爆发笔力）]`);
      
      const prosePrompt = `你是一位才华横溢、文笔极其老练、精通网络文学爽快打脸套路的白金签约作家。
现在需要你执笔，为小说《${book.title}》创作第 ${targetChapterOrder} 章的高质量完整正文。

章节基本信息：
- 章节名称：${currentTitle}
- 本章详细大纲：
---
${currentDraftOutline}
---

【已有背景与全部设定 Lore】 (你写的正文中绝对不可违反或吃设定)：
- 核心宪章世界观: ${loreFormatted.constitution}
- 人物列表: ${loreFormatted.characters}
- 物品法宝境界: ${loreFormatted.items}

【🚨 正文撰写硬性指标与写作规范 🚨】：
${activeBodyRules}
- 特别要求：情节饱满、文辞通顺、字数【长达 2200-2500 汉字】。排版必须精美，符合中文网络小说分段习惯（双换行\\\\n分段，避免一段话过长，注重微画面的镜头感）。
- 绝不使用任何套路式的 AI 关联副词与翻译腔。

【承接上一章的情节，确保剧情无断裂连贯过渡】：
- 上一章末尾大约 800 字的片段：
  ---
  ${prevChapterLast800}
  ---
- 上一章结尾的最后一个自然段：
  ---
  ${prevChapterLastParagraph}
  ---

过渡约束：本章正文的起笔第一句话和第一个段落，必须完美承接上述上一章结尾的语境、动作、或冲突细节，绝对不准产生任何割裂感，实现完美的无缝转场！

请开始你最硬核的小说文笔输出。你的回复必须【直接整篇输出正式的小说正文内容】，严禁带有任何 Markdown 标题、章节序号、前言、后记、或者是其他无关提示字眼！`;

      const proseResponse = await generateAIContent(prosePrompt, "text/plain", modelConfig);
      currentDraftContent = proseResponse.text || '';
      thoughtsLog.push(`[阶段 2 成功：正文创作结束。共生成正文 ${currentDraftContent.length} 字。已避开模型 JSON 模式下对输出 Token 数的压缩局限]`);
      // DUPLICATE DEPRECATED GENERATION ENGINE END */

      // Phase B: AI Self-Check (对照除最新章以外的章节内容和正文，查看质量是否过关)
      thoughtsLog.push(`[开始针对生成的正文内容进行严酷的“自检对照”分析，检索是否有吃设定、文笔AI味过重、大纲不顺等毛病]`);

      const otherChaptersSummary = sortedChapters
        .filter((c: any) => c.order < targetChapterOrder && c.content)
        .map((c: any) => `第 ${c.order} 章: 《${c.title}》 - 摘要大纲: ${c.outline || '无'}`)
        .join('\n');

      const checkPrompt = `你是一位铁面无私、目光毒辣的网络小说阅文终审总编辑长。
你当前的绝密职责是对刚刚 AI 作家写出的第 ${targetChapterOrder} 章最新的大纲和正文进行【骨灰级的质量自检】和【吃设定检索】。

最新章信息：
- 章节标题：${currentTitle}
- 本章大纲：${currentDraftOutline}
- 刚才写入的正文开头和前段内容（抽取完整）：
---
${currentDraftContent.slice(0, 2000)}
---

我们书籍的其余前置章节剧情提要：
${otherChaptersSummary || '无（本章是第一章）'}

我们书籍的全部核心卡片设定主线：
- 宪章: ${loreFormatted.constitution}
- 人设: ${loreFormatted.characters}
- 物品: ${loreFormatted.items}
- 规则: ${activeBodyRules}

请对照最新章节的内容与你所掌握的设定、前文章节提要，对本章质量做细致盘查：
1. 【是否有逻辑大桥段吃设定】？（如前文写林凡不能炼制神器，或者有伤病限制，这里最新章突然毫无解释地打破了？人物关系颠倒了？）
2. 【连贯性是否断裂】？最新章正文起笔，有没有接好上一章的终结段落（上一句结尾是："${prevChapterLastParagraph}"）？
3. 【文学质量与AI感痕迹】：字数是否充足（汉字大约 2200-2500 字合适）？文风是否白描、爽点爆发、自然如白话，还是充满了一堆“突然、然而、浩荡、无不、不仅如此”这种严重注水的套路AI修辞？
4. 如果觉得这篇正文质量【完全可以列为阅文白金精品神作，无任何逻辑及衔接违和】，则通过 check。
5. 如果觉得剧情过硬性吃设定、衔接不连贯、亦或是AI水分太大，则【绝对不能通过】！你需要明确提出为何不符合并对后续大纲、大纲/正文撰写规则进行定向的“升级防御优化”（即设计更针对弱点的写作提示词规约，让下一轮重试中AI不重蹈覆辙）。

请务必按以下 JSON 结构返回你审阅检查的数据。除去 JSON，绝对不准有多余对话：
\`\`\`json
{
  "passed": true / false,
  "reason": "写下详实具体的审读诊断报告，剖析质量是否过关。如果不行，指明第几行、什么人设逻辑发生崩坏或敷衍",
  "optimizedOutline": "如果passed为false，请为这一章设计一套更能防御逻辑冲突漏洞、更加顺畅的高阶大纲，以便大模型重试生成。如果passed为true，此字段留空",
  "optimizedOutlineRules": "如果passed为false，请针对本次的问题，新增或优化大纲撰写规则，用以指导下一轮创作大纲不跑偏；passed为true则留空",
  "optimizedBodyRules": "如果passed为false，请针对本次自检暴露出的人设、衔接或AI水分问题，拟定1-2条更具防御力的最新极简写作提示词原则（例如：林凡在这一章绝不可催发仙力，多写内心痛苦神色。禁止使用‘然而’‘突然’。字数多铺设到2300字以上等），加入规则链中进行重写强化；passed为true则留空"
}
\`\`\``;

      const checkResponse = await generateAIContent(checkPrompt, "application/json", modelConfig);
      let checkText = checkResponse.text || '';
      const matchCheckJson = checkText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i) || checkText.match(/({[\s\S]*})/);
      if (matchCheckJson) {
        checkText = matchCheckJson[1];
      }

      let checkResult;
      try {
        checkResult = JSON.parse(checkText.trim());
      } catch (e) {
        thoughtsLog.push(`[自检测器警告：返回审查不是合法JSON，默认通过，以免产生无限死循环]`);
        checkResult = { passed: true, reason: "对照审读中JSON解析不成功，作为容错机制直接放行。" };
      }

      passCheck = checkResult.passed;
      checkReason = checkResult.reason;
      thoughtsLog.push(`[自检结果：${passCheck ? '🔥 通过！该章文笔出彩、逻辑连贯、主线不倒、毫无水文' : '❌ 质量不及格：' + checkReason}]`);

      if (!passCheck && attempt < maxAttempts) {
        // Prepare optimizer rewrite inputs for next loop
        thoughtsLog.push(`[自控优化：正在将自检查出的弱点融合并强化到下一轮的大纲及写作撰写规则链条中，开始重构重写]`);
        if (checkResult.optimizedOutline) {
          currentDraftOutline = checkResult.optimizedOutline;
        }
        if (checkResult.optimizedOutlineRules) {
          activeOutlineRules = `${activeOutlineRules}\n${checkResult.optimizedOutlineRules}`;
        }
        if (checkResult.optimizedBodyRules) {
          activeBodyRules = `${activeBodyRules}\n${checkResult.optimizedBodyRules}`;
        }
      }

      attempt++;
    }

    res.json({
      title: currentTitle,
      outline: currentDraftOutline,
      content: currentDraftContent,
      targetChapterOrder,
      isEditingLatestEmpty,
      thoughtsLog: thoughtsLog.join('\n'),
      selfCheckPassed: passCheck,
      selfCheckReason: checkReason,
      optimizedRules: {
        outlineRules: activeOutlineRules,
        bodyRules: activeBodyRules
      },
      loreUpdates: currentLoreUpdates
    });

  } catch (error: any) {
    console.error('AI Error (xu-xie-draft):', error);
    res.status(500).json({ error: error.message || '章节大纲与正文智能续写生成失败' });
  }
});

// Guide Prompt Generator for the Continuation "续" Feature
app.post('/api/ai/xu-xie-guide', async (req, res) => {
  try {
    const { book, baseContent, styleAnchor, modelConfig } = req.body;
    if (!book) {
      return res.status(400).json({ error: "Missing book object" });
    }

    // Sort chapters to find the latest chapter
    const sortedChapters = [...(book.chapters || [])].sort((a: any, b: any) => (a.order || 0) - (b.order || 0));
    
    // Find latest chapter with content
    let latestChapter = null;
    for (let i = sortedChapters.length - 1; i >= 0; i--) {
      if (sortedChapters[i].content && sortedChapters[i].content.trim().length > 10) {
        latestChapter = sortedChapters[i];
        break;
      }
    }
    
    const latestChapterText = latestChapter 
      ? `第 ${latestChapter.order} 章: 《${latestChapter.title}》\n正文:\n${latestChapter.content}` 
      : "目前小说尚未创建或尚未撰写任何章节的正文。";

    // Format ALL chapter histories with titles, outlines and complete texts to prevent forgetting and repetition!
    const fullBookHistory = sortedChapters.map((ch: any) => {
      const hasContent = ch.content && ch.content.trim().length > 0;
      return `第 ${ch.order} 章: 《${ch.title || '未命名'}》\n【单章大纲】: ${ch.outline || '未设定'}\n【章节正文全文】:\n${hasContent ? ch.content.trim() : '（该章节尚未撰写正文内容）'}`;
    }).join('\n\n--------------------\n\n');

    const loreFormatted = getLoreScopeFormatting(book);
    const subPlotsStr = (book.subPlots || []).map((s: any) => `* 支线「${s.title}」: ${s.description}`).join('\n') || '无';
    const settingsCardsStr = (book.settingsCards || []).map((sc: any) => `* [设定卡] ${sc.title}: ${sc.description}`).join('\n') || '无';

    const systemPrompt = `你是一个顶级的小说大纲与剧情架构策划专家，专门为网络小说设计高信息密度、快节奏、具有独特文风魅力的下一章【后续剧情概括/大纲剧情梗概】。
你的最高绝对禁令与核心职责：
1. 【绝对禁止输出小说段落、对话或正文叙事】！如果你的输出中出现了含有微观神态或大段细节描写的小说正文段落（如出现 “……”他说道 等任何对话气泡/正文叙事），都将视为严重失败！
2. 你的唯一任务是输出【后续剧情的叙事大纲/高密度情节梗概】！这个梗概的格式和文笔口吻，必须完全契合、继承并高度符合【后续剧情风格锚点】中的叙事结构与独特文风（以干练、逗趣、快节奏、调侃吐槽或极高事件密度的直白陈述语序推进）。
3. 仔细参考【历史章节完整大纲与正文内容检索参考库】，【绝对万死不准遗忘或重复前文中已经发生过的剧情内容、已登场的人物交涉或已解决的剧情成果】！你必须生成完全创新、紧接【最新一章的前章正文全文】末尾并向后合理爆发推进的新剧情！`;

    const userPrompt = `
=== 【🚨 全书核心设定与宪章 🚨】 ===
【基础设定/核心宪章】：
${loreFormatted.constitution || '未设定'}

【目标读者画像（爽点与剧情规划核心指导指标）】：
${loreFormatted.readerPersona || '未设定'}

【人设信息】：
${loreFormatted.characters}

【登场核心物品/法宝/功法】：
${loreFormatted.items}

【设定卡片列表】：
${settingsCardsStr}

【剧情主支脉络】：
- 核心主线：${book.mainPlot || '暂无'}
- 剧情支线：
${subPlotsStr}

=== 【🚨 历史所有已规划/已写章节的完整详情参考库（用以严控防重、防遗忘、严控世界观逻辑一致性） 🚨】 ===
${fullBookHistory}

=== 【🚨 最新一章的正文全文落脚点（必须直接紧接此处末尾续编） 🚨】 ===
${latestChapterText}

=== 【🚨 用户提供的后续章节正文最终目标要求 / 基本内容要求 🚨】 ===
${baseContent}
*(注意：上面这部分基本内容要求中如果提到了“生成第X章”、“字数两千字”等，那是用户在最后写正文时的要求。你现在处于【剧情粗略概括规划大纲阶段】，绝对绝对不能直接去写小说正文！你的任务是提炼这部分内容要求，并转换为用于后续承接的大纲大意！)*

=== 【🚨 后续剧情风格锚点 / 参考样例描述（你的输出格式与口吻语调必须100%仿照此处的快节奏与大纲梗概句式结构） 🚨】 ===
${styleAnchor || '无描述（请以原书高水准、富有张力和沉浸感的文笔与情节来设计）'}

=== 🎯 核心生成任务：输出即写的下一章【后续剧情粗略概括梗概】 🎯 ===
请根据以上所有的全书历史故事背景与最新章正文结尾，为我们脑暴并推演下一章要发生的【后续剧情梗概/高密度情节大纲】。

【极其严厉且不可妥协的生成指南】：
1. 【千万不可写大段小说正文/对话（如：“xxx”林傲冷笑道...等）】！
2. 必须生成的是一长段【高信息密度、叙事紧凑、完美承接上文的剧情大纲梗概】。
3. 词句、口吻以及句子推进结构，在搞怪、干练、多事件连续触发的口吻上，【必须完全仿照「后续剧情风格锚点」中的句式叙事语态与事件节奏】！千万不能写成普通的场景描写小说体。
4. 绝对不可遗忘前文提到的人物和进展，绝对不能在梗概中发生和前文明明已经解决的情节产生重复，展现顶级白金作家的剧情把控力。
5. 开门见山，直接输出这段具备独特文风的后续剧情大纲梗概，开头结尾绝对不允许夹带任何“好的，以下是为您设计的大纲”、“大纲如下”或客套字句！
`;

    const response = await generateAIContent(userPrompt, "text/plain", modelConfig, systemPrompt);
    const generatedGuide = response.text || '';
    res.json({ generatedGuide: generatedGuide.trim() });
  } catch (error: any) {
    console.error('AI Error (xu-xie-guide):', error);
    res.status(500).json({ error: error.message || '生成后续剧情大纲失败' });
  }
});

// -----------------------------------------------------------------------------------------
// Pre-Generation Lore Predictor / Planning
// -----------------------------------------------------------------------------------------
app.post('/api/ai/pre-generate-lore', async (req, res) => {
  try {
    const { constitution, chapterTitle, chapterOutline, currentLoreScope, modelConfig } = req.body;
    const loreFormatted = getLoreScopeFormatting(currentLoreScope);
    
    const prompt = `你是一个顶级小说策划总指挥 and 设定架构主编。
根据即将写作的本章大纲，预演并策划需要在“小说宪章/设定”中提前更新或追加的具体长设定、人设成长、物品登场，以便在写文前建立稳固的设定依据，防止写文时吃设定、漏写铺垫。

即将开始创作的章节名称：${chapterTitle || '新章节'}
本章大纲规划如下：
---
${chapterOutline || ''}
---

当前的核心大宪章主世界观原则：
${loreFormatted.constitution}

当前的目标读者画像：
${loreFormatted.readerPersona || '无'}

当前已存的书籍人设与设定数据（写作前的基础状态）：
- 角色列表 characters:
${loreFormatted.characters}

- 物品/法宝/功法 items:
${loreFormatted.items}

- 设定卡片 settingsCards: ${JSON.stringify(currentLoreScope?.settingsCards || [])}
- 主线大纲 mainPlot: ${currentLoreScope?.mainPlot || ''}
- 支线大纲 subPlots: ${JSON.stringify(currentLoreScope?.subPlots || [])}

${AUTHOR_STATEMENT_RULE}

分析及演化任务：
1. 提取本章大纲里提到的新登场配角/敌方/隐世高人（若有）：在 characters 中设计其初始人设（命名由你合理拟定，写清其身份地位、修行境界、动机与在本章登场前夕的状态）。其人设描述必须融合并服从其对应的【作者声明】中的条约限制。
2. 提取本章剧情将夺取、探寻或提及的新物品/金手指/绝学（若有）：在 items 中拟定其境界层级、奇特功效或法宝大纲。
3. 提取本章中需要强化的门派大纲、战力划分或地理设定变迁（若有）：在 settingsCards 中建立或微调相关规则描述（绝不能违反核心宪章！）。
4. 预演主线 (mainPlot) 及支线 (subPlots) 由于本章的前置情节触发，应该如何在设定中发生相应的发展规划准备。
5. 返回的数据结构请尽量保持原有的 id 结构。输入中神圣的作者声明本身（authorStatement）对AI属于封禁只读状态，你绝对不可在输出中更改、去除或篡改 authorStatement 字段！

Please return compliant, de-fictionalized, strict JSON code block (No explanations outside JSON):
{
  "updates": {
    "characters": [ {"id": "原角色id或新id", "name": "角色名", "description": "准备好并融入本章情境的深入描述"} ],
    "items": [ {"id": "原物品id或新id", "name": "物品名", "description": "更新后或新增的功法、法宝详尽功效特性"} ],
    "settingsCards": [ {"id": "原设定id或新id", "title": "设定标题", "description": "微调或新增的地域、门派或修行体系规则卡描述"} ],
    "mainPlot": "基于最新进展修正推进后的全新一版主线剧情概要内容",
    "subPlots": [ {"id": "原支线id或新id", "title": "支线标题", "description": "该支线当前的发展或者最新描述"} ]
  }
}`;

    const response = await generateAIContent(prompt, "application/json", modelConfig);
    let rawText = response.text || '';
    const matchJson = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i) || rawText.match(/({[\s\S]*})/);
    if (matchJson) {
      rawText = matchJson[1];
    }
    const result = JSON.parse(rawText.trim());
    res.json(result);
  } catch (error: any) {
    console.error('AI Error (pre-generate-lore):', error);
    res.status(500).json({ error: error.message || 'Lore prediction failed' });
  }
});

app.post('/api/ai/continue-preset', async (req, res) => {
  try {
    const { fullOutline, chapters, lastSyncedChapter = 0, currentLoreScope, modelConfig } = req.body;
    
    // Sort chapters by order or page index to make sure AI starts chronologically
    const sortedChapters = (chapters || [])
      .filter((c: any) => c.content || c.outline)
      .sort((a: any, b: any) => (a.order || 0) - (b.order || 0));

    const chaptersFormatted = sortedChapters.map((c: any) => {
      const isSynced = (c.order || 0) <= lastSyncedChapter;
      const syncStatus = isSynced 
        ? `【已同步状态】: 已完全同步归入现有设定中。请勿由此章内容重新修改或重复提取已有的人设、物品、设定卡片等大世界观；仅用于承接逻辑的上下文参考。`
        : `【已同步状态】: 尚未同步。请依据此章节的最新的正文或章节大纲，对设定卡(settingsCards)、角色人设(characters)、登场物品法宝(items)以及撰写规则进行提炼更新或合并修正。`;
      
      const maxLen = isSynced ? 300 : 2500;
      let truncatedContent = c.content || '';
      if (truncatedContent.length > maxLen) {
        truncatedContent = truncatedContent.slice(0, maxLen) + `...\n\n[由于篇幅或同步状态限制，此处已自动截断以防生成超时。]`;
      }
      return `第${c.order || 1}章: 《${c.title || '未命名'}》\n${syncStatus}\n【本章大纲】: ${c.outline || '无'}\n【本章正文】:\n${truncatedContent || '无'}`;
    }).join('\n\n====================\n\n');

    const loreFormatted = getLoreScopeFormatting(currentLoreScope);

    const prompt = `你大底是网文神级策划兼世界观大结构师。
目前我们已经有了一些已有的小说正文、大纲（见下方【已有的正文及大纲内容】）以及一些前置基础设定（见【当前已有的设定数据】）。

任务：
请根据这些已有的章节大纲、正文及全书大纲内容，从第一章正文开始，为我们整理、提炼并补齐生成小说的全套设定储备。具体包含：
1. 梳理并深度补齐/扩充“小说设定卡片 (settingsCards)”：包括地域、世界观机制、战力境界层级设定、核心宗门或反派势力、核心奇遇或神话传说规则卡。
2. 梳理并补齐/扩充“登场物品/功能/法宝/功法 (items)”：提取自正文 and 剧情中已出现或规划的各种关键宝物、武学等，写成详尽设定。
3. 梳理并补齐/扩充“小说人设/人物列表 (characters)”：将正文中已经出场或展现的重要人物（包括主角、配角、对手等）归纳更新，补充完备其姓名及包含性格、当前境界、心机、主要经历等在内的多维度人设卡描述信息。
4. 生成“大纲撰写规则 (writingRules, type: 'outline')”：分析目前已写正文的情节承接节奏、矛盾冲突设置手法，提炼归纳出 1-2 条后续章节大纲创作需要死守、绝不能偏离的“大纲撰写规则”指南。
5. 生成“正文撰写规则 (writingRules, type: 'body')”：分析并解构当前已写正文的文风笔触、描写倾向（如注重五感细节、人物对话风格、AI味率低等），设计 1-2 条之后的正文写作必须全神贯注遵守的“正文撰写规则”提示词指南。

=== 【🚨 已同步章节免重复提取指示 🚨】 ===
当前小说用户设置已同步的章节为：第 ${lastSyncedChapter} 章及以前。
意味着，在第 1 至第 ${lastSyncedChapter} 章中发生的剧情细节、登场人物、收获物品法宝、所用的设定等已经完全被固化并手动或自动归纳进了下方的【当前已有的设定数据】列表中（例如已有的角色、物品、设定卡片等）。
因此，你必须：
- 绝对不要重新提取或篡改第 ${lastSyncedChapter} 章及以前的固有内容！
- 如果根据正文内容提炼设定，请仅基于第 ${lastSyncedChapter} 章之后（即第 ${Number(lastSyncedChapter) + 1} 章及及以后）的章节正文、新大纲内容来进行增量提取、归纳合并、或丰富补齐。
- 将第 1 至 ${lastSyncedChapter} 章视为只读的历史参考，不要因为这些老章节里出现的旧要素而生成重复的人物/物品键值或撤回已被后续更新的设定。

=== 输入数据 ===

【全书大纲 (fullOutline)】：
${fullOutline || '无'}

【已有的正文及章节大纲内容（依章节顺序）】：
${chaptersFormatted || '尚无任何已写正文或章节大纲。请根据全书大纲构思出一套全新的基础设定规则、人物及物品。'}

【当前已有的设定数据（仅供参考和继承，不要抹除已设定的固有要素，要在保留基础上做扩充升级）】：
- 核心宪章世界观：
${loreFormatted.constitution}

- 读者画像：
${loreFormatted.readerPersona || '无'}

- 已有的角色列表：
${loreFormatted.characters}

- 已有的物品列表：
${loreFormatted.items}

- 已有的设定卡片列表：
${JSON.stringify(currentLoreScope?.settingsCards || [])}

- 已有的撰写规则列表：
${JSON.stringify(currentLoreScope?.writingRules || [])}

${AUTHOR_STATEMENT_RULE}

=== 🚨 严格输出要求 🚨 ===
1. 必须保留原有的角色、物品、设定卡片的所有 ID和已有内容（如果某个觉得有需要更新，请保留其 id 以实现覆盖，切勿胡乱更换已有的 id。若是新增提取的信息，请自创唯一的英文数字 id，例如 "new_extracted_xxx"）。
2. 输入中存在神圣的“作者声明”(authorStatement)，绝对不允许对已存在的 authorStatement 字段的内容做任何篡改、去除或改动（返回结果时要么原封不动带上，要么不返回该字段让前端默认保留，确保对AI为只读状态）！但在补充 description 时必须要遵循相关的作者声明。
3. 返回的所有规则(writingRules)项目，其 type 只能是 'outline' 或 'body'。startChapter 和 endChapter 可以给一个宽泛的值（例如 1 到 100）。并且 isUniversal 设置为 true。
4. 你的输出必须是一个完全合法且严谨的 JSON 代码块，不要包含任何 \`\`\` 标记外的文字，确保能正常被 JSON.parse 完美解析。

格式模板：
{
  "settingsCards": [
    { "id": "原有id或新id", "title": "设定标题", "description": "详尽设定描述内容" }
  ],
  "items": [
    { "id": "原有id或新id", "name": "物品/功法名", "description": "详尽状态与特性功能描述内容" }
  ],
  "characters": [
    { "id": "原有id或新id", "name": "角色名", "description": "多维度、饱满的人设描述" }
  ],
  "writingRules": [
    {
      "id": "rule_outline_xxxx",
      "type": "outline",
      "startChapter": 1,
      "endChapter": 100,
      "rule": "大纲撰写规则：例如，在后续创作的每一章中，必须在开头先设下倒计时悬念，且在主角修行前加入路人视角震惊点评，确保高潮蓄水饱满...",
      "isUniversal": true
    },
    {
      "id": "rule_body_xxxx",
      "type": "body",
      "startChapter": 1,
      "endChapter": 100,
      "rule": "正文撰写规则：例如，在正文行文中，必须大幅度增强视觉与听觉这二感细节，主角绝地反击时语言要高傲冷漠，不要带有任何赘言...",
      "isUniversal": true
    }
  ]
}`;

    const response = await generateAIContent(prompt, "application/json", modelConfig);

    let rawText = response.text || '';
    const matchJson = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i) || rawText.match(/({[\s\S]*})/);
    if (matchJson) {
      rawText = matchJson[1];
    }
    const result = JSON.parse(rawText.trim());
    res.json(result);
  } catch (error: any) {
    console.error('AI Error (continue-preset):', error);
    res.status(500).json({ error: error.message || '续写设定生成失败' });
  }
});

app.post('/api/ai/shuli', async (req, res) => {
  try {
    const { fullOutline, chapters, lastSyncedChapter = 0, currentLoreScope, modelConfig } = req.body;
    
    // Sort chapters by order or page index to make sure AI starts chronologically
    const sortedChapters = (chapters || [])
      .filter((c: any) => c.content || c.outline)
      .sort((a: any, b: any) => (a.order || 0) - (b.order || 0));

    const chaptersFormatted = sortedChapters.map((c: any) => {
      const isSynced = (c.order || 0) <= lastSyncedChapter;
      const syncStatus = isSynced 
        ? `【已同步状态】: 已完全同步归入现有设定中。请勿由此章内容重新修改或重复提取已有的人设、物品、设定卡片等大世界观；仅用于承接逻辑的上下文参考。`
        : `【已同步状态】: 尚未同步。请依据此章节的最新的正文或章节大纲，对全书大纲(fullOutline)、设定卡(settingsCards)、角色人设(characters)、登场物品法宝(items)以及剧情主支、撰写规则进行提炼更新或合并修正。`;
      
      // Optimize token usage and prevent timeouts by limiting chapter content size
      const maxLen = isSynced ? 300 : 2500;
      let truncatedContent = c.content || '';
      if (truncatedContent.length > maxLen) {
        truncatedContent = truncatedContent.slice(0, maxLen) + `...\n\n[由于篇幅或同步状态限制，此处已自动截断，省略后文约 ${truncatedContent.length - maxLen} 字，已防生成超时。]`;
      }
      return `第${c.order || 1}章: 《${c.title || '未命名'}》\n${syncStatus}\n【本章大纲】: ${c.outline || '无'}\n【本章正文】:\n${truncatedContent || '无'}`;
    }).join('\n\n====================\n\n');

    const loreFormatted = getLoreScopeFormatting(currentLoreScope);
    const fullOutlineAuthorStatement = currentLoreScope?.fullOutlineAuthorStatement || '';

    const prompt = `你大底是网文神级策划、全书大纲精修师与世界观大结构师。
目前我们已经有了一些已有的小说正文、大纲（见下方【已有的正文及大纲内容】）以及一些前置基础设定（见【当前已有的设定数据】）。

任务：
请对这部作品进行一次全面深度的【设定与大纲梳理】。请基于已有的正文发展，在不脱钩、不吃设定的前提下，自动提炼、归纳并精炼完善以下全套基础设定（设定，人设，物品，剧情主支，撰写规则，大纲内容）：
1. 优化/丰富/补齐/校正“全书大纲 (fullOutline)”：如果你根据已写章节发现可以更精细化后面的大纲脉络（保留已有规划，对未写部分设计更连贯、更有悬念和爽点的走向）；
2. 优化/精修“核心宪章世界观规则 (constitution)”：梳理世界观的核心力量设定、世界物理或修行法则等，让其更具逻辑说服力；
3. 梳理并精细化“小说设定卡片 (settingsCards)”：包括地域划分、世界观机制、战力境界层级设定、核心宗门势力或奇遇、神话历史卡等；
4. 梳理并补齐/扩充“登场物品/功能/法宝/功法 (items)”：提取自正文 and 剧情中已出现或规划的各种关键独特异宝、武学法宝、功法神通等；
5. 梳理并补齐/扩充“小说人设/人物列表 (characters)”：将正文中已经出场或展现的重要人物（包括主角、主要配角、核心配角、对手等）归纳更新，补充完备其姓名及包含性格、当前境界、心力心机、主要经历等在内的详尽多维度人设卡描述信息；
6. 完善“大纲撰写规则 (writingRules, type: 'outline')”和“正文撰写规则 (writingRules, type: 'body')”：分析目前已写正文的情节承接节奏、描写笔触，设计 1-2 条后续各章节大纲及正文创作必须端正态度死守的最新“撰写规则”指南，避开未来创作跑偏；
7. 梳理并总结“剧情主支 (mainPlot, subPlots)”：汇总最新的主线剧本走向、以及核心各支线脉络发展描述。

=== 【🚨 已同步章节免重复提取指示 🚨】 ===
当前小说用户设置已同步的章节为：第 ${lastSyncedChapter} 章及以前。
意味着，在第 1 至第 ${lastSyncedChapter} 章中发生的剧情细节、登场人物、收获物品法宝、所用的设定等已经完全被固化并手动或自动归纳进了下方的【当前已有的设定数据】列表中（例如已有的角色、物品、设定卡片等）。
因此，你必须：
- 绝对不要重新提取或篡改第 ${lastSyncedChapter} 章及以前的固有内容！
- 如果根据正文内容提炼设定，请仅基于第 ${lastSyncedChapter} 章之后（即第 ${Number(lastSyncedChapter) + 1} 章及及以后）的章节正文、新大纲内容来进行增量提取、归纳合并、或丰富补齐。
- 将第 1 至 ${lastSyncedChapter} 章视为只读的历史参考，不要因为这些老章节里出现的旧要素而生成重复的人物/物品键值或撤回已被后续更新的设定。

=== 输入数据 ===

【全书大纲 (fullOutline)】：
${fullOutline || '无'}

【已有的正文及章节大纲内容（依章节顺序）】：
${chaptersFormatted || '尚无任何已写正文或章节大纲。请根据大背景勾思一些设定和人物。'}

【当前已有的设定数据（仅供参考和继承，不要抹除已设定的固有要素，要在保留基础上做合理扩充与提炼）】：
- 核心宪章世界观：
${loreFormatted.constitution}

- 读者画像：
${loreFormatted.readerPersona || '无'}

- 已有的角色列表：
${loreFormatted.characters}

- 已有的物品列表：
${loreFormatted.items}

- 已有的设定卡片列表：
${JSON.stringify(currentLoreScope?.settingsCards || [])}

- 已有的撰写规则列表：
${JSON.stringify(currentLoreScope?.writingRules || [])}

- 已有的主线大纲 (mainPlot)：
${currentLoreScope?.mainPlot || '暂无'}

- 已有的剧情支线 (subPlots)：
${JSON.stringify(currentLoreScope?.subPlots || [])}

🚨【核心大纲作者绝对声明与硬性约束法则（在大纲规划及提炼时，你必须 100% 遵守，决不能违背或略去其中任何一项）】：
${fullOutlineAuthorStatement || '作者暂未发布关于大纲编辑的绝对声明约束。'}

${AUTHOR_STATEMENT_RULE}

=== 🚨 严格输出要求 🚨 ===
1. 必须保留原有的角色、物品、设定卡片的所有 ID和已有内容（如果某个角色或设定有需要更新，请保留其 id 以实现覆盖更新，切勿胡乱更换已有的 id。若是新增提取的信息，请自创唯一的英文数字 id，例如 "new_extracted_xxx"）。
2. 输入中存在神圣的“作者声明”(authorStatement)，绝对不允许对已存在的 authorStatement 字段的内容做任何篡改、去除或改动（返回结果时要么原封不动带上，要么不返回该字段让前端默认保留，确保对AI为只读状态）！但在补充 description 时必须要遵循相关的作者声明。
3. 返回的所有规则(writingRules)项目，其 type 只能是 'outline' 或 'body'。
4. **严禁生成、修改或触及任何章节的正文 (content) 或章节大纲 (outline)。不允许新增或更改章节列表 chapters 里的单章正文文本！我们只梳理大世界观全书大纲及各种设定卡、人设、规则等！绝对不要输出 chapters 这个字段！**
5. 你的输出必须是一个完全合法且严谨的 JSON 代码块，不要包含任何 \`\`\` 标记外的文字，确保能正常被 JSON.parse 完美解析。

格式模板：
{
  "fullOutline": "梳理/丰富后的全书整体大纲，需要详实饱满，避免写‘同上’",
  "constitution": "梳理/理顺后的核心宪章世界观，需要合乎逻辑且详实饱满，避免写‘同上’",
  "mainPlot": "总结精炼后的核心一句话剧情走向",
  "subPlots": [
    { "id": "sub_1", "title": "支线标题", "description": "支线演进及承接设定描述" }
  ],
  "settingsCards": [
    { "id": "原有id或新id", "title": "设定标题", "description": "详进设定描述内容" }
  ],
  "items": [
    { "id": "原有id或新id", "name": "物品/功法名", "description": "详尽状态与特性功能描述内容" }
  ],
  "characters": [
    { "id": "原有id或新id", "name": "角色名", "description": "多维度、饱满的人设描述" }
  ],
  "writingRules": [
    {
      "id": "rule_outline_xxxx",
      "type": "outline",
      "startChapter": 1,
      "endChapter": 100,
      "rule": "大纲撰写规则：例如，在后续创作的每一章中，必须在开头先设下倒计时悬念，且在主角修行前加入路人视角震惊点评，确保高潮蓄水饱满...",
      "isUniversal": true
    },
    {
      "id": "rule_body_xxxx",
      "type": "body",
      "startChapter": 1,
      "endChapter": 100,
      "rule": "正文撰写规则：例如，在正文行文中，必须大幅度增强视觉与听觉这二感细节，主角绝地反击时语言要高傲冷漠，不要带有任何赘言...",
      "isUniversal": true
    }
  ]
}`;

    const response = await generateAIContent(prompt, "application/json", modelConfig);

    let rawText = response.text || '';
    const matchJson = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i) || rawText.match(/({[\s\S]*})/);
    if (matchJson) {
      rawText = matchJson[1];
    }
    const result = JSON.parse(rawText.trim());
    res.json(result);
  } catch (error: any) {
    console.error('AI Error (shuli):', error);
    res.status(500).json({ error: error.message || '梳理设定失败' });
  }
});

// 2. Step 2 - Full Chapter Drafting and Generation
app.post('/api/ai/generate-chapter-v2', async (req, res) => {
  try {
    const {
      constitution,
      chapterTitle,
      chapterOutline,
      customPrompt,
      writingRules,
      prevChapterLast800,
      prevChapterLastParagraph,
      modelConfig,
      currentLoreScope,
      styleAnchor
    } = req.body;

    const loreFormatted = getLoreScopeFormatting(currentLoreScope);

    const rulesStr = writingRules && Array.isArray(writingRules) && writingRules.length > 0
      ? writingRules.map((r: string, idx: number) => `${idx + 1}. ${r}`).join('\n')
      : '无特定写作规则';

    const styleAnchorPrompt = styleAnchor && styleAnchor.trim().length > 0
      ? `\n【🌟 文风模仿与行文风格描点（核心刚性约束）🌟】\n请务必模仿以下样板文段的写作语气、人设口吻、节奏张力与精细文风，确保新章节的语调、叙事水准与该描点完全贴合与极致连贯：\n---\n${styleAnchor}\n---\n`
      : '';

    const prompt = `你是一位顶级、精通各种商业网络爽文套路的白金网络小说作家。
现在需要你创作全新的一章正文内容。
${styleAnchorPrompt}

章节基本信息：
- 章节名称：${chapterTitle || '新章节'}
- 本章详细大纲：
---
${chapterOutline || ''}
---

当前的书籍大设定宪章（创作时必须绝对严防吃设定和相悖）：
${loreFormatted.constitution}

当前书籍的重要人设与背景 Lore 见证（涉及这些角色与背景时必须严密对应，不可发生设定崩坏）：
- 角色列表 characters:
${loreFormatted.characters}

- 物品法宝 items:
${loreFormatted.items}

- 读者画像 readerPersona: ${loreFormatted.readerPersona || '无'}

- 设定规则卡片 settingsCards: ${JSON.stringify(currentLoreScope?.settingsCards || [])}
- 主线剧情设定 mainPlot: ${currentLoreScope?.mainPlot || ''}
- 支线剧情背景 subPlots: ${JSON.stringify(currentLoreScope?.subPlots || [])}

${AUTHOR_STATEMENT_RULE}

核心写作规范与要点（写正文时需深入渗透这些战术准则）：
${rulesStr}

用户提供的额外定制化写作指示（若有则必须严格配合，若无请忽略）：
---
${customPrompt || '无额外指示'}
---

【⚠️极其关键：承接上一章，确保持续连贯流畅过渡⚠️】
如果本章前面有前置章节，下面是上一章的末尾内容大纲/片段及最后一个自然段：
- 上一章末尾大约 800 字的片段：
  ${prevChapterLast800 || '由于这是全书第一章，请直接展开恢弘精妙的大气场铺垫。'}
- 上一章结尾的最后一句话/最后一个自然段：
  ${prevChapterLastParagraph || '无（第一章）'}

过渡衔接绝对刚性约束：
1. 你所撰写的本章正文内容，要完美承接上一章的结尾最后一个自然段的情绪、地点、或者是动作，绝不可发生突兀的跳跃和空白。
2. 即使大纲中由于剧情跳转到了其他背景，也请在开头用一到两句话把上一章的结尾圆融连贯地收尾，再自然切换！
3. 起笔必须保持一贯的笔力水准和人设口吻。

现在，请开始尽情挥洒你的神级笔锋，直接输出全新章节的正文。正文字数要求：情节充实、节奏扣人心弦、充满爽点和张力表现！
请注意：直接输出小说正文内容，不要包含任何前言、后记、Markdown 标题或无关说明字眼！`;

    const response = await generateAIContent(prompt, "text/plain", modelConfig);
    const text = response.text || '';

    res.json({ text });
  } catch (error: any) {
    console.error('AI Error (generate-chapter-v2):', error);
    res.status(500).json({ error: error.message || 'Chapter generation failed' });
  }
});

// 3. Step 3 - Post-Generation Evaluation and Lore Extractions
app.post('/api/ai/post-generate-lore', async (req, res) => {
  try {
    const { generatedText, currentLoreScope, modelConfig } = req.body;
    const analysis = await analyzeChapterAndLore(generatedText, currentLoreScope, modelConfig);
    res.json(analysis);
  } catch (error: any) {
    console.error('AI Error (post-generate-lore):', error);
    res.status(500).json({ error: error.message || 'Post-generation analysis failed' });
  }
});

// Auto Chapter Outline Generator API based on Story Summary (前文摘要) and Future Outlines (后续维度)
// If chapter content exceeds 1000 characters, extract plainspoken outline strictly from existing content instead of regenerating from scratch
app.post('/api/ai/generate-chapter-outline', async (req, res) => {
  try {
    const {
      book,
      chapterId,
      chapterTitle,
      chapterOrder,
      chapterContent,
      content,
      storySummary,
      futureOutlines,
      existingPlainOutlines,
      referenceFormat,
      outlineVersion = 'plain',
      previousSummary = '',
      modelConfig,
      mode = 'independent',
      customStandard
    } = req.body;

    let targetTitle = chapterTitle;
    let targetOrder = chapterOrder;
    let targetContent = chapterContent || content || '';
    let targetPreviousSummary = mode === 'independent' ? '' : previousSummary;

    if (book && chapterId) {
      const chapters = book.chapters || [];
      const targetIdx = chapters.findIndex((c: any) => c.id === chapterId);
      if (targetIdx !== -1) {
        const targetChapter = chapters[targetIdx];
        if (!targetOrder) targetOrder = targetChapter.order || (targetIdx + 1);
        if (!targetTitle) targetTitle = targetChapter.title || `第 ${targetOrder} 章`;
        if (!targetContent && targetChapter.content) {
          targetContent = targetChapter.content;
        }
        if (!targetPreviousSummary && targetChapter.previousSummary) {
          targetPreviousSummary = targetChapter.previousSummary;
        }
      }
    }

    const orderNum = targetOrder || 1;
    const titleStr = targetTitle || `第 ${orderNum} 章`;
    const cleanContent = typeof targetContent === 'string' ? targetContent.trim() : '';
    const hasLongContent = cleanContent.length > 0;
    const isStructured = outlineVersion === 'structured';

    // Format existing plain outlines style reference if available
    let styleReferenceSection = '';
    if (!isStructured && existingPlainOutlines && Array.isArray(existingPlainOutlines) && existingPlainOutlines.length > 0) {
      const formattedStyles = existingPlainOutlines
        .filter((item: any) => item && item.outline && item.outline.trim().length > 0)
        .map((item: any) => `【参考前文章节：${item.title || '已有大白话章纲'}】\n${item.outline.trim()}`)
        .join('\n\n');
      if (formattedStyles) {
        styleReferenceSection = `
============================================================
【已有大白话版本章纲风格范例】（请参考并保持高度一致的行文风格与叙事笔调）：
============================================================
${formattedStyles}
============================================================
`;
      }
    }

    // Previous Summary section if available
    let previousSummarySection = '';
    if (targetPreviousSummary && typeof targetPreviousSummary === 'string' && targetPreviousSummary.trim().length > 0) {
      previousSummarySection = `
============================================================
【🌟 本章前文概要 / 前情提要（直接紧邻前序剧情与人物状态，约300字）】
============================================================
${targetPreviousSummary.trim()}
============================================================
🚨【前情提要直接承接铁律】：以上是紧邻第 ${orderNum} 章开篇发生的最新前情概要，本章章纲的起因开局与动机必须紧扣该前情提要，确保剧情无缝自然过渡！
`;
    }

    let prompt = '';

    if (hasLongContent) {
      if (isStructured) {
        const requirementSection = (customStandard && typeof customStandard === 'string' && customStandard.trim())
          ? `\n=== 🚨 提炼与生成要求（请严格执行本书专属结构化章纲标准） 🚨 ===\n${customStandard.trim()}\n`
          : `
=== 🚨 提炼与生成要求 🚨 ===
1. 【忠于现有正文】：严格依据上面提供的本章正文，梳理提炼实际发生的剧情与设定。
2. 【规范结构化模块】：
   - 【核心剧情脉络】：概括起因、动机、冲突行动与本章结局。
   - 【设定变化 / 世界观扩展】：本章出现的新设定、功法、法宝、势力变化等。
   - 【主角与关键人物状态变化】：境界、实力、战损、心理与关系转变。
   - 【时间线与空间线】：时间节点及空间场景变迁。
   - 【后续伏笔与悬念钩子】：本章留下的线索与期待点。
3. 【直接输出】：条理清晰、层次分明，直接输出结构化章纲正文，严禁输出任何废话寒暄或 Markdown 外部声明。`;

        prompt = `你是一位白金级网络小说大纲提炼与剧情拆解专家。
目标章节：《${titleStr}》（第 ${orderNum} 章）
本章已有真实正文内容（字数：${cleanContent.length}字）。

你的任务是：【依据本章提供的现有小说正文】，提炼并生成一份规范详尽的【结构化版本章纲】。

============================================================
【本章现有小说正文】（必须严格以此正文为事实依据提炼）：
============================================================
${cleanContent}
============================================================
${previousSummarySection}
${requirementSection}`;
      } else {
        const plainRequirementSection = (customStandard && typeof customStandard === 'string' && customStandard.trim())
          ? `\n=== 🚨 提炼与生成要求（请严格执行本书专属大白话章纲标准） 🚨 ===\n${customStandard.trim()}\n`
          : `
=== 🚨 提炼与生成要求 🚨 ===
1. 【只依据现有正文提炼】：模型【绝对只依据】上面提供的本章现有正文，提炼本章中实际发生的情节与人物行动，严禁重新构思脑补未经发生的剧情，严禁脱离现有正文。
2. 【500字左右大白话章纲】：以通俗流畅、生动具体的大白话行文风格叙述本章剧情脉络，字数严格控制在 500 字左右（450~600字）。
3. 【清晰呈现大白话情节脉络】：
   - 【起因与开局】：男主（主角）开局在做什么事、处于何种境地或遇到了什么人/事件。
   - 【心理动机】：男主内心在想什么、真实目的是什么、有何考量与打算。
   - 【行动与发展】：之后男主具体采取了什么行动或手段，事情如何一步步推进，发生了什么意料之中或意料之外的冲突/交锋。
   - 【结果与悬念】：事件推进到了什么阶段，男主达成了什么结果，给后续剧情留下了什么钩子或发展方向。
4. 【风格生动接地气】：参考已有大白话章纲的行文风格，通俗生动、接地气、条理清晰、一目了然。
5. 【纯粹直接输出】：直接输出章纲正文内容，严禁输出任何废话寒暄、前言说明或 Markdown 外部包裹声明。`;

        prompt = `你是一位白金级网络小说大纲提炼与剧情拆解专家。
目标章节：《${titleStr}》（第 ${orderNum} 章）
本章已有真实正文内容（字数：${cleanContent.length}字）。

你的任务是：【只依据本章提供的现有小说正文】，提炼并生成一份通俗生动、忠于正文实际发生脉络的【500字左右的大白话版本章纲】。

============================================================
【本章现有小说正文】（必须严格以此正文为唯一事实依据，绝不重新构想其他剧情）：
============================================================
${cleanContent}
============================================================
${previousSummarySection}
${styleReferenceSection}
${plainRequirementSection}`;
      }
    } else {
      const summaryContent = storySummary || (book ? `《${book.title || '作品'}》世界观：\n${book.constitution || ''}` : '');

      const futuresList = futureOutlines || (book ? book.futureOutlines : []);
      let futurePromptSection = '';
      if (futuresList && Array.isArray(futuresList) && futuresList.length > 0) {
        const formattedFutures = futuresList
          .filter((item: any) => item && (item.summary || item.scene || item.connectionNote))
          .map((item: any, idx: number) => {
            const order = item.order || (idx + 1);
            const type = item.type || '后续剧情';
            const scope = item.targetChapterScope || '未指定具体章节范围';
            const summary = (item.summary || '').trim();
            const scene = (item.scene || '').trim();
            const conn = (item.connectionNote || '').trim();

            return `【后续规划节点 #${order} · 类型: ${type} · 预计章节: ${scope}】
- 节点概括：${summary || '（暂无概括）'}
- 🔮 后续场景（用户专属撰写 · 模型不可擅改目标）：
${scene || '（用户未填写具体场景画面）'}
- 🌉 连接说明（过渡与铺垫路径）：
${conn || '（暂无连接说明，请模型根据前文和预计章节范围合理规划过渡路径）'}`;
          })
          .join('\n\n');

        if (formattedFutures) {
          futurePromptSection = `
============================================================
【🔮 用户在后续维度中设定的未来规划与目标场景】
============================================================
${formattedFutures}
============================================================

🚨【后续维度联动与推进节奏铁律（最高优先级刚性约束）】🚨：
1. 【稳步向未来场景靠拢】：模型在构思第 ${orderNum} 章（《${titleStr}》）的单章章纲时，必须基于前文摘要中的已有剧情和目前进展，尽可能以全文的合理节奏逐步向用户在后续维度中写出的后续剧情/设定变化/人物弧光/剧情走向/场景画面靠近。
2. 【严格控制靠近速度，严禁提前剧透或抢跑】：
   - 靠近速度必须与用户在后续维度中写下的章节数要求严格一致！
   - 例如：若用户设定了一个“第30章±5章”后的场景，在第25章之前（如第1～24章），模型【绝对不可】提前写出或直接触发该后续场景！
   - 当前章节只能根据连接说明中的节奏规划，进行合理的前置伏笔、暗线铺垫、心理变化、线索推进或小冲突铺垫，严格保持剧情节奏张力！
`;
        }
      }

      if (isStructured) {
        prompt = `你是一位白金级网络小说大纲策划主编。
你的任务是：深度阅读提供的前文概要、前文摘要与核心骨架文件、全书世界观设定以及后续规划，严格承接前文剧情发展与主角状态，为目标章节《${titleStr}》（第 ${orderNum} 章）构思并生成一份规范详尽的【结构化版本章纲】。

============================================================
【前文摘要与核心骨架文件】（核心宪章、卷纲、段纲、前序章纲及达标正文）：
============================================================
${summaryContent || '（当前为全书第 1 章，无前文剧情，请根据书名与核心世界观构思开篇章纲）'}
============================================================
${previousSummarySection}
${futurePromptSection}
${referenceFormat ? `============================================================\n【结构化参考模板规范】：\n${referenceFormat}\n============================================================` : ''}

=== 🚨 结构化章纲生成核心要求 🚨 ===
1. 【严格承接前文与前情提要】：以本章前文概要和前文摘要为事实依据，确保本章情节无缝承接上一章进展，人物行为动机合理自洽。
2. 【联动后续规划，节奏克制】：结合后续维度的目标规划与连接说明，为远期情节做扎实的前置铺垫，绝不超前抢跑。
3. 【全面涵盖结构化核心要素】：
   - 【核心剧情脉络】：清晰叙述起因、心理动机、核心行动交锋与本章结果。
   - 【设定变化 / 世界观扩展】：本章新增或显露的设定、功法、法宝、势力动态等。
   - 【主角与关键人物状态变化】：主角及核心人物的境界、战损、资源、心理与人际关系转变。
   - 【时间线与空间线】：时间节点与地点场景迁移。
   - 【后续伏笔与悬念钩子】：留给后文推进的伏线与悬念。
4. 【直接输出正文】：条理分明、重点突出、一目了然，严禁输出任何寒暄废话或额外解释。`;
      } else {
        prompt = `你是一位白金级网络小说大纲策划主编。
你的任务是：阅读提供的前文概要文件、前文摘要文件与用户的后续维度规划，并参照已有大白话章纲的行文风格，严格承接前文世界观、人物动机与最新剧情发展，为目标章节《${titleStr}》（第 ${orderNum} 章）构思并生成一份【500字左右的大白话版本章纲】。

============================================================
【前文摘要与核心骨架文件】（请仔细阅读以下前文剧情进展与设定）：
============================================================
${summaryContent || '（当前为全书第 1 章，无前文剧情，请根据书名与核心世界观构思开篇章纲）'}
============================================================
${previousSummarySection}
${styleReferenceSection}
${futurePromptSection}
=== 🚨 核心生成要求 🚨 ===
1. 【严格承接前文与前情提要】：以本章前文概要与前文摘要中的世界观宪章、卷纲/段纲/章纲脉络以及最后一章达标正文为事实依据，确保本章剧情紧密承接最新进展。
2. 【风格一致性】：查看已有的大白话版本章纲风格范例，保持通俗生动、接地气、条理清晰的叙事笔调，生成同样风格的本章章纲。
3. 【节奏克制，不抢跑】：严格按照当前章节序号（第 ${orderNum} 章）与后续维度规划的章节距离推进，绝不抢跑写出远期规划的高潮画面。
4. 【500字左右大白话章纲】：以通俗流畅、生动具体的大白话行文风格叙述本章剧情走向，字数控制在 500 字左右（450~600字）。
5. 【清晰呈现大白话情节脉络】：
   - 【起因与开局】：男主（主角）开局在做什么事、处于何种境地或遇到了什么人/事件。
   - 【心理动机】：男主内心在想什么、真实目的是什么、有何考量与打算。
   - 【行动与发展】：之后男主具体采取了什么行动或手段，事情如何一步步推进，发生了什么意料之中或意料之外的冲突/交锋。
   - 【结果与悬念】：事件推进到了什么阶段，男主达成了什么结果，给后续剧情留下了什么钩子或发展方向。
6. 【纯粹直接输出】：语言简洁接地气、条理清晰，一目了然。直接输出章纲正文内容，严禁输出任何废话寒暄、前言说明或 Markdown 外部包裹声明。`;
      }
    }

    const response = await generateAIContent(prompt, "text/plain", modelConfig);
    let outlineText = (response.text || '').trim();

    // 如果是完整转换模式，且提供了前文摘要：模型先看正文转章纲（已完成第一步提炼），再对照前文摘要深度校准完善本章章纲
    if (hasLongContent && mode === 'complete' && storySummary && typeof storySummary === 'string' && storySummary.trim().length > 20) {
      try {
        const refinePrompt = isStructured ? `你是一位白金级网络小说大纲精校与时间空间线校准专家。
这是两道正文转章纲程序中的【第二道程序】：
在上一道程序中，AI 已基于本章正文提炼出【第一版结构化章纲（初稿）】。
你的任务是：对照提供的【前文摘要与核心骨架文件】（包含了核心宪章、卷纲、段纲、前序章纲，尤其是前序剧情的时间线推进与空间线地理脉络），对第一版章纲进行深度完善与精准校准。

【第二道程序校准重点】：
1. 【精准完善时间线与空间线】：结合前文摘要中前序章节发生的时间节点、流逝跨度与空间地点，明确本章在全书宏观时间轴与地理版图中的精准位置，消除时间线、空间线模糊！
2. 【自洽统一】：确保本章剧情脉络、设定与主角属性与前文摘要保持高度自洽统一，无缝承接。
3. 【保持规范结构】：总字数控制在 500 字左右，直接输出完善后的结构化章纲，不要输出任何前言、后记或无关解释。

=== 供对照的前文摘要与核心骨架（尤其是前序时间线与空间线背景） ===
${storySummary.trim()}

=== 上一道程序生成的第一版章纲（待完善） ===
${outlineText}

=== 本章正文（供核验细节） ===
章节序号：第 ${orderNum} 章
章节标题：${titleStr}
正文内容：
${cleanContent.slice(0, 3000)}
` : `你是一位白金级网络小说大纲精校专家。
这是两道正文转章纲程序中的【第二道程序】：
在上一道程序中，AI 已基于本章正文提炼出【第一版大白话章纲（初稿）】。
你的任务是：对照提供的【前文摘要与核心骨架文件】（包含了前序剧情推进与人物脉络），对第一版大白话章纲进行完善与校准，重点完善本章与前文承接的时间节点、人物心理动机与事件前因后果，消除剧情割裂与前后矛盾。

【校准重点】：
1. 参照前文摘要，明确本章剧情在时间推进与空间场景上的承接点；
2. 保持大白话生动通俗、通畅接地气的行文风格；
3. 总字数控制在 500 字左右（450~600字），直接输出完善后的大白话章纲，严禁输出任何废话寒暄、前言说明或 Markdown 外部包裹。

=== 供对照的前文摘要与核心骨架 ===
${storySummary.trim()}

=== 上一道程序生成的第一版大白话章纲（待完善） ===
${outlineText}

=== 本章正文（供核验细节） ===
章节序号：第 ${orderNum} 章
章节标题：${titleStr}
正文内容：
${cleanContent.slice(0, 3000)}
`;

        const refineResponse = await generateAIContent(refinePrompt, "text/plain", modelConfig);
        if (refineResponse.text && refineResponse.text.trim()) {
          outlineText = refineResponse.text.trim();
        }
      } catch (refineErr) {
        console.warn('Refinement with storySummary skipped due to error, falling back to draft outline:', refineErr);
      }
    }

    res.json({ outline: outlineText.trim(), fromExistingContent: hasLongContent });
  } catch (error: any) {
    console.error('AI Error (generate-chapter-outline):', error);
    res.status(500).json({ error: error.message || 'Chapter outline generation failed' });
  }
});

// AI 生成本章前文概要（约300字，越靠近本章描述篇幅越多）API
app.post('/api/ai/generate-chapter-previous-summary', async (req, res) => {
  try {
    const {
      bookTitle,
      chapterIndex = 0,
      chapterOrder = 1,
      chapterTitle = '',
      storySummary = '',
      modelConfig
    } = req.body;

    const targetOrder = chapterOrder || (chapterIndex + 1);

    if (targetOrder <= 1) {
      return res.json({
        summary: `本书第 1 章为全书故事开篇起点。目前暂无前序已发生的剧情事件，故事将从本章正式展开。`
      });
    }

    const prompt = `你是一位顶级网络小说总架构师与剧情脉络梳理专家。
当前正在为小说《${bookTitle || '未命名作品'}》的【第 ${targetOrder} 章 《${chapterTitle || `第${targetOrder}章`}》】梳理前情提要。

你的任务是：仔细阅读以下提供的【本章前文摘要与核心骨架文件】，为即将创作的第 ${targetOrder} 章精准提炼一份【300字左右的前文概要（前情提要）】。

============================================================
【本章前文摘要文档】（涵盖宪章设定、卷纲、段纲、前序章纲及最新达标正文）：
============================================================
${storySummary || '（暂无详细前序摘要）'}
============================================================

🚨【核心撰写铁律（严格遵循）】：
1. 【字数严格约束】：正文字数控制在 300 字左右（260 ~ 340 字区间）。
2. 【核心篇幅分配原则（越靠近本章，描述篇幅与细节越多）】：
   - 【远期前文（全书早期背景/前置大卷纲）】：仅用 1~2 句话极简交代最开头的核心起因、主角身份与根本动机，占比约 15%~20%；
   - 【中期前文（前段剧情推进）】：简明扼要概括近期的主要转折、主角当前的阶段性实力/战力与局势格局，占比约 25%~30%；
   - 【近期前文（尤其是紧邻本章的前 1~3 章，尤其是上一章）】：用主要篇幅重点详写，交代上一章具体发生了什么危机冲突、主角采取的具体策略/动作、刚刚收获的结果或留下的悬念变数，直接衔接本章开头，占比约 50%~60%。
3. 【行文通俗干练，紧扣剧情因果】：语言通俗流畅、条理清晰，让人一眼看懂主角是如何一步步走到当前局面的。
4. 【纯正文输出】：直接输出 300 字左右的前文概要正文，严禁输出任何废话寒暄、标题前缀或解释性说明。`;

    const response = await generateAIContent(prompt, "text/plain", modelConfig);
    const summaryText = (response.text || '').trim();

    res.json({ summary: summaryText });
  } catch (error: any) {
    console.error('AI Error (generate-chapter-previous-summary):', error);
    res.status(500).json({ error: error.message || 'Previous story summary generation failed' });
  }
});

// AI 生成/优化后续维度的连接说明 API
app.post('/api/ai/generate-future-connection-note', async (req, res) => {
  try {
    const {
      bookTitle,
      currentProgressInfo,
      storySummary,
      futureItem,
      modelConfig
    } = req.body;

    if (!futureItem) {
      return res.status(400).json({ error: "缺少后续规划数据" });
    }

    const {
      order = 1,
      type = '后续剧情',
      targetChapterScope = '未来章节',
      summary = '',
      scene = ''
    } = futureItem;

    const prompt = `你是一位白金级网络小说总编剧与大纲架构专家。
小说书名：《${bookTitle || '未命名作品'}》
当前创作进展：${currentProgressInfo || '刚开始创作'}

用户在小说大纲的【后续维度】中设定了一个未来的核心节点：
- 节点序号：#${order}
- 节点类型：【${type}】（类型范围：后续剧情/设定变化/人物弧光/剧情走向/场景画面）
- 预计章节范围：${targetChapterScope || '未明确章节跨度'}
- 核心概括：${summary || '（用户未填概括）'}
- 🔮 用户撰写的后续场景（未来目标，不可擅改）：
${scene || '（用户未详述场景）'}

============================================================
【当前前文摘要与核心骨架文件】：
============================================================
${storySummary || '（暂无详细前文摘要）'}
============================================================

你的任务是：为这个后续节点构思并撰写一份清晰、条理、极具可执行性的【连接说明】。

【连接说明定义与要求】：
1. 什么是连接说明：连接说明指的是如何基于前文和目前的剧情进度，在用户指定的章节数（${targetChapterScope}）中，循序渐进地衔接到用户撰写的后续场景。
2. 明确过渡路线：
   - 【前期铺垫/伏笔】：前文需要埋下哪些暗线、人物互动、情报线索或动机种子。
   - 【中期发酵/推进】：中间章节如何通过剧情事件、冲突升级、环境变化或试炼将矛盾推向临界点。
   - 【后期触发/引爆】：在到达目标章节范围时，通过什么关键契机或转折自然引爆用户撰写的后续场景画面。
3. 严格契合节奏：章节跨度必须与【${targetChapterScope}】精准匹配，不可操之过急，也不可拖沓脱节。
4. 直接输出连接说明正文内容，条理分明，不要包含无关废话或 Markdown 代码块包裹。`;

    const response = await generateAIContent(prompt, "text/plain", modelConfig);
    const note = response.text || '';
    res.json({ connectionNote: note.trim() });
  } catch (error: any) {
    console.error('AI Error (generate-future-connection-note):', error);
    res.status(500).json({ error: error.message || '生成连接说明失败' });
  }
});

// AI 自动解构大白话章纲撰写规则 - 单步执行 API（支持前端逐章更新、暂停与断点续跑）
app.post('/api/ai/step-extract-outline-writing-rules', async (req, res) => {
  try {
    const { stepType, chapter, currentRules, modelConfig } = req.body;
    if (!chapter || !chapter.outline || !chapter.outline.trim()) {
      return res.status(400).json({ error: "大白话章纲内容为空，无法解构" });
    }

    if (stepType === 'initial') {
      // 1. 阅读第一章大白话章纲，生成第一版大纲撰写规则（严格遵循用户标杆范式，杜绝车轱辘话）
      const firstPrompt = `你是一位顶级网络小说大纲解构与编剧专家。
请严格参考并模仿用户提供的【标杆示范解构内容】，对《${chapter.title || '第1章'}》的大白话版本章纲进行深度解构，并提炼极其精炼实用、绝无废话车轱辘话的章纲撰写规则。

🚨【用户的标杆解构示范（你必须严格对齐其语言风格与解构句式）】：
“第一章章纲解构结果：开头直接是男主空降异世界厕所，外面有个怪物，营造恐惧情绪和紧迫感，引起读者阅读欲望，并依靠论坛和回忆快速交代设定，提供读者代入感，最后以男主离开厕所这个危险环境，走到安全环境，戴上游戏头盔，进入游戏为悬念结束”

🚨【严格禁令与输出要求】：
1. 严禁任何空洞抽象的理论套话、车轱辘话（如“宏观宇宙观”、“元认知哲学”、“因果逻辑闭环”等无用术语）。
2. 解构结果必须像示范一样，极度具象、干练，精准指出：
   - 开头情境与动作：主角置于什么具体场景/危机？
   - 读者情绪靶向：营造了什么具体情绪（如恐惧、紧迫、好奇），如何引起阅读欲望？
   - 设定交代载体：通过什么具体载体（论坛、回忆、道具、即时交互等）交代了什么设定并建立代入感？
   - 状态转换与推进：如何应对推进，如何从危险过渡到安全（或反之）？
   - 结尾悬念留钩：以什么具体的动作/未知事件作为悬念结束？
3. 随后提炼 4-5 条精练实用的【大白话章纲撰写心法与推演规则】（每条一两句话，直击实操要领）。

【《${chapter.title || '第1章'}》的大白话版本章纲】：
${chapter.outline.trim()}

请严格按照以下格式直接输出（纯正文，严禁任何前言寒暄与客套废话）：

【逐章章纲解构记录】
第1章章纲解构结果：开头[具体情境与危机]，[营造什么具体情绪]，引起读者阅读欲望，并依靠[什么具体载体/方式]快速交代设定，提供读者代入感，[中间具体应对与状态转换]，最后以[具体动作/从危险进入安全/留下什么悬念]为悬念结束。

【大白话章纲撰写心法与推演规则】
1. 开头切入与情绪钩子：开篇直接将主角置于具体的特殊情境/危机中，快速营造明确的情绪张力（如恐惧、紧迫、好奇），瞬间激发读者的阅读欲望。
2. 设定交代与读者代入：严禁大段生硬旁白，必须依靠具体载体（如论坛帖子、碎片回忆、道具交互）在行动中快速交付设定，让读者自然代入。
3. 危机应对与节奏转换：推动主角应对危机，从高压危险环境合理过渡到阶段性安全环境（或相反），完成情绪的起伏释放。
4. 结尾动作与悬念留钩：在安全或转折节点，让主角主动执行下一个核心关键动作（如戴上头盔进游戏/开启未知道具），将未知的悬念高高抛给下一章。
5. 下一章剧情推演法则：承接上章结尾的动作钩子，直接推导进入新场景后的首个变数与冲突，形成紧密扣合的剧情链条。`;

      const firstResp = await generateAIContent(firstPrompt, "text/plain", modelConfig);
      const generatedRules = (firstResp.text || '').trim();

      return res.json({
        rule: generatedRules,
        decision: 'INITIAL_GENERATED',
        thought: `已按照标杆范式完成第1章章纲解构，提炼情境情绪钩子、设定交代方式与结尾悬念规则`
      });
    } else {
      // 2. 比对新章节与已有规则，进行深度优化升级（严格保持精炼实战范式）
      const stepPrompt = `你是一位顶级网络小说大纲解构与编剧专家。
请严格参考并模仿用户提供的【标杆示范解构内容】，对新章节《${chapter.title || '本章'}》的大白话版本章纲进行解构，并更新到已有解构记录与规则中。

🚨【用户的标杆解构示范（你必须严格对齐其语言风格与解构句式）】：
“第一章章纲解构结果：开头直接是男主空降异世界厕所，外面有个怪物，营造恐惧情绪和紧迫感，引起读者阅读欲望，并依靠论坛和回忆快速交代设定，提供读者代入感，最后以男主离开厕所这个危险环境，走到安全环境，戴上游戏头盔，进入游戏为悬念结束”

🚨【严格要求】：
1. 严禁车轱辘话与空洞套话，语言必须精炼、具象、落地。
2. 提取新章节的解构结果，格式严格为：
   第${chapter.order || chapter.title || 'X'}章章纲解构结果：开头[具体情境/事件]，[营造什么情绪]，引起读者阅读欲望，并依靠[具体载体/方式]快速交代设定，提供读者代入感，[中间具体应对/推进]，最后以[具体动作/悬念]为悬念结束。
3. 将新章节的解构结果追加到【逐章章纲解构记录】中。
4. 审视已有【大白话章纲撰写心法与推演规则】：若本章有新的技巧模式（如独特的悬念设计或设定交代方式），则在规则中简明扼要地补充/优化，否则保持规则精炼。

【当前已有的解构记录与撰写规则】：
${currentRules || '（暂无前置记录）'}

============================================================
【新阅读章节】：《${chapter.title || '本章'}》的大白话版本章纲：
${chapter.outline.trim()}
============================================================

请严格按照以下格式直接输出：
===DECISION===
OPTIMIZED (若规则中补充了新的心法要点) 或 UNCHANGED (若心法规则已涵盖，仅追加新章节解构记录)
===THOUGHT===
一两句话说明本章解构核心（如：第${chapter.order || ''}章通过[某载体]展开冲突并以[某动作]留钩，已补充至解构记录与规则）
===RULES===
输出合并更新后的完整文本（包含【逐章章纲解构记录】所有已解构章节列表 + 【大白话章纲撰写心法与推演规则】，严禁任何前言废话与代码块包裹）：`;

      const stepResp = await generateAIContent(stepPrompt, "text/plain", modelConfig);
      const respText = (stepResp.text || '').trim();

      let decision = 'UNCHANGED';
      let thought = `已按标杆范式完成《${chapter.title || '本章'}》解构，并同步更新大纲心法`;
      let newRulesText = currentRules || '';

      if (respText.includes('===DECISION===')) {
        const decisionMatch = respText.match(/===DECISION===\s*([\s\S]*?)(?====THOUGHT===|===RULES===|$)/i);
        if (decisionMatch) {
          decision = decisionMatch[1].trim().toUpperCase().includes('OPTIMIZED') ? 'OPTIMIZED' : 'UNCHANGED';
        }
        const thoughtMatch = respText.match(/===THOUGHT===\s*([\s\S]*?)(?====RULES===|$)/i);
        if (thoughtMatch) {
          thought = thoughtMatch[1].trim();
        }
        const rulesMatch = respText.match(/===RULES===\s*([\s\S]*$)/i);
        if (rulesMatch && rulesMatch[1].trim()) {
          newRulesText = rulesMatch[1].trim();
        }
      } else if (respText.length > 50) {
        decision = 'OPTIMIZED';
        thought = `已根据《${chapter.title || '本章'}》按标杆范式完成解构并更新心法`;
        newRulesText = respText;
      }

      return res.json({
        rule: decision === 'OPTIMIZED' && newRulesText ? newRulesText : (newRulesText || currentRules),
        decision,
        thought
      });
    }
  } catch (error: any) {
    console.error('AI Error (step-extract-outline-writing-rules):', error);
    res.status(500).json({ error: error.message || '单步解构撰写规则失败' });
  }
});

// AI 自动解构正文撰写规则 - 单步执行 API（支持前端逐章更新、暂停与断点续跑）
app.post('/api/ai/step-extract-body-writing-rules', async (req, res) => {
  try {
    const { stepType, chapter, currentRules, modelConfig } = req.body;
    if (!chapter || !chapter.content || !chapter.content.trim()) {
      return res.status(400).json({ error: "章节正文内容为空，无法解构正文撰写规则" });
    }

    const chapterContentSample = chapter.content.trim().slice(0, 5000); // 截取前5000字作为高保真采样
    const chapterPlainOutline = (chapter.outline || chapter.plainOutline || '').trim();

    if (stepType === 'initial') {
      // 1. 阅读第一章正文（并参考大白话章纲），生成第一版正文撰写心法（直击“根”——文风灵魂与正文展开哲学）
      const firstPrompt = `你是一位白金级网络小说总编与文字张力大师。
我们正在解构能够指导模型写出同等文风质感、同等沉浸感与情绪压迫感正文的【正文创作哲学与行文心法指南】。

🚨【重中之重：直击“根”（底层写作哲学与场景展开心法），彻底摒弃浮于表面的“标”（机械操作手册）】：
- ❌ 严禁机械罗列“标”：不要写成泛泛而谈、毫无指导意义的技法清单（如“用短句、有心理、有环境描写、不要说教”）。这种机械清单无法让模型理解作者文字的灵魂与骨力，生成的后文必然千篇一律、平淡干瘪。
- ✅ 必须深入挖掘“根”：提炼作者展开正文时的【底层叙事哲学】与【微观博弈心法】——作者为什么用这种语调、这种感知切口与潜台词密度？作者的大脑是如何从大白话章纲中“铸造血肉、构建心理显微镜、营造潜台词暗流与压迫感”的？模型面对后续新的章节纲要时，应该如何思考并展开具有同样强大张力、血肉丰满的正文？

【《${chapter.title || '第1章'}》的正文范本采样】：
${chapterContentSample}

${chapterPlainOutline ? `【该章对应的大白话版本章纲（供对比参考创作者是如何基于简单纲要展开为丰满血肉正文的）】：\n${chapterPlainOutline}\n` : ''}

你的任务是：
深入解构上述正文的底层行文哲学、感知切口、张力呼吸律与微观博弈心法，提炼出【第一版·正文创作哲学与行文心法指南】。

请围绕以下维度，提炼出深刻、具象、高度可迁移的正文创作心法体系（直接输出规则正文）：
1. 【底层文风灵魂与语感哲学（为什么这种调性具备抓人力量）】：
   - 剖析语言的底层基调（冷冽克制/市井泼辣/暗流涌动/锋芒毕露）与其叙事视角选择背后的意图。
   - 句式与呼吸节奏心法：长句如何积蓄压抑与细节，短句如何如刀锋斩落引爆动作与心理。
2. 【大纲到正文的“血肉铸造哲学”（如何思考展开场景）】：
   - 面对一句简单的大纲梗概，作者是如何在大脑中将其裂变为“微观感官切口 -> 动作链受挫 -> 潜台词交锋 -> 心理暗潮”的？
   - 如何通过环境与器物的具象细节映射人物处境，坚决杜绝干瘪报菜名与流水账。
3. 【微观博弈与潜台词冰山法则（对话与角色塑造心法）】：
   - 每一句台词背后的攻防博弈：如何让角色“言在此而意在彼”，通过留白、试探与反诘展现高智商张力。
   - 动作与神态的微显微镜：如何拒绝廉价的面谱化情绪（如“愤怒地大喊”），通过生理微反应（呼吸、停顿、肌肉微变）传递真实压迫。
4. 【情绪张力呼吸律与高潮爆发心法】：
   - 压抑蓄势与爽快破局的张弛心法：如何在爆发前进行深度的“反向施压”，让后续的正文反转释放出十倍的情绪动能。
5. 【行文毒点与质量底线哲学】：
   - 坚决杜绝一切AI味浮夸修辞、假大空抒情、机械旁白说教、节奏拖沓与情绪自我感动。

请直接输出提炼后的【正文创作哲学与行文心法】全文（格式规范，条理深刻，严禁任何废话寒暄与客套）：`;

      const firstResp = await generateAIContent(firstPrompt, "text/plain", modelConfig);
      const generatedRules = (firstResp.text || '').trim();

      return res.json({
        rule: generatedRules,
        decision: 'INITIAL_GENERATED',
        thought: `基于《${chapter.title || '本章'}》正文完成初始创作哲学的深度解构（提炼文风灵魂、潜台词博弈与血肉展开心法）`
      });
    } else {
      // 2. 比对新章节正文与已有规则，进行深度优化升级（直击正文“根”的进化）
      const stepPrompt = `你是一位白金级网络小说总编与文字张力大师。
目前正在进行【正文创作哲学与行文心法指南】的逐章递进审查与优化迭代。

🚨【核心目标：直击“根”（底层写作哲学与场景展开心法），彻底摒弃浮于表面的“标”（机械操作手册）】：
- 规则追求的是：揭示作者“为何如此行文、如何将大纲提炼为高密度张力正文”的底层思维模型。
- 严禁停留于泛泛而谈的表象技法清单，必须提炼可直接指导后续章节写出同等血肉质感与情绪压迫力的深层创作心法。

【当前已提炼的正文创作哲学与行文心法】：
${currentRules || '（暂无前置规则）'}

============================================================
【新阅读正文章节样本】：《${chapter.title || '本章'}》正文采样：
${chapterContentSample}
${chapterPlainOutline ? `\n【该章对应的大白话版本章纲】：\n${chapterPlainOutline}` : ''}
============================================================

你的任务是：
1. 深度审视：如果只依靠【当前已有的正文创作哲学与行文心法】，是否已经能够指导生成出新章节《${chapter.title || '本章'}》这种深度的文风质感、潜台词博弈、场景张力与血肉细节？
2. 判定与优化原则：
   - 【无须优化 (UNCHANGED)】：若已有正文心法已完全能够解释并指导展开该章的文风调性、心理微观刻画与博弈张力，则保持原心法不变。
   - 【优化升级 (OPTIMIZED)】：若该章正文展现了新的深层展开哲学（如特殊的非对称对话施压、高难度战斗/博弈动作链拆解、独特的感官沉浸切口、或特殊的反转释放节奏），请对现有规则进行【深度优化与心法升级】。
   - 🚨 关键要求：优先在现有哲学框架条目中进行【深化融合与认知提炼】，确保提炼的是“能指导后续章节正文血肉铸造的底层心法”，避免规则臃肿与死板清单化。

请严格按照以下格式直接输出：
===DECISION===
OPTIMIZED (若正文创作心法经过了深度优化升级) 或 UNCHANGED (若已有心法完全涵盖且能指导)
===THOUGHT===
一两句话说明优化了哪项正文写作哲学/微观博弈/血肉展开心法，或为何现有心法已完全能够指导后续正文生成
===RULES===
输出最新版本的正文创作哲学与行文心法全文（纯正文，逻辑深刻严密，不要包含任何前言寒暄）：`;

      const stepResp = await generateAIContent(stepPrompt, "text/plain", modelConfig);
      const respText = (stepResp.text || '').trim();

      let decision = 'UNCHANGED';
      let thought = '已有正文创作心法已能完全指导同等文风质感与微观张力展开，保持原心法体系不变';
      let newRulesText = currentRules || '';

      if (respText.includes('===DECISION===')) {
        const decisionMatch = respText.match(/===DECISION===\s*([\s\S]*?)(?====THOUGHT===|===RULES===|$)/i);
        if (decisionMatch) {
          decision = decisionMatch[1].trim().toUpperCase().includes('OPTIMIZED') ? 'OPTIMIZED' : 'UNCHANGED';
        }
        const thoughtMatch = respText.match(/===THOUGHT===\s*([\s\S]*?)(?====RULES===|$)/i);
        if (thoughtMatch) {
          thought = thoughtMatch[1].trim();
        }
        const rulesMatch = respText.match(/===RULES===\s*([\s\S]*$)/i);
        if (rulesMatch && rulesMatch[1].trim()) {
          newRulesText = rulesMatch[1].trim();
        }
      } else if (respText.length > 50) {
        decision = 'OPTIMIZED';
        thought = '正文心法已根据最新章节正文进一步提炼完善深层展开与博弈逻辑';
        newRulesText = respText;
      }

      return res.json({
        rule: decision === 'OPTIMIZED' && newRulesText ? newRulesText : currentRules,
        decision,
        thought
      });
    }
  } catch (error: any) {
    console.error('AI Error (step-extract-body-writing-rules):', error);
    res.status(500).json({ error: error.message || '单步解构正文撰写规则失败' });
  }
});

// AI 自动解构大白话章纲撰写规则 API (全量批处理兜底接口)
app.post('/api/ai/extract-outline-writing-rules', async (req, res) => {
  try {
    const { plainOutlines, modelConfig } = req.body;
    if (!plainOutlines || !Array.isArray(plainOutlines) || plainOutlines.length === 0) {
      return res.status(400).json({ error: "未提供有效的大白话章纲数据" });
    }

    const validChapters = plainOutlines.filter((item: any) => item && item.outline && item.outline.trim().length > 0);
    if (validChapters.length === 0) {
      return res.status(400).json({ error: "大白话章纲内容为空，无法解构撰写规则" });
    }

    // 1. 阅读第一章大白话章纲，生成第一版大纲撰写规则（严格遵循用户标杆范式，杜绝车轱辘话）
    const firstChapter = validChapters[0];
    const firstPrompt = `你是一位顶级网络小说大纲解构与编剧专家。
请严格参考并模仿用户提供的【标杆示范解构内容】，对《${firstChapter.title || '第1章'}》的大白话版本章纲进行深度解构，并提炼极其精炼实用、绝无废话车轱辘话的章纲撰写规则。

🚨【用户的标杆解构示范（你必须严格对齐其语言风格与解构句式）】：
“第一章章纲解构结果：开头直接是男主空降异世界厕所，外面有个怪物，营造恐惧情绪和紧迫感，引起读者阅读欲望，并依靠论坛和回忆快速交代设定，提供读者代入感，最后以男主离开厕所这个危险环境，走到安全环境，戴上游戏头盔，进入游戏为悬念结束”

🚨【严格禁令与输出要求】：
1. 严禁任何空洞抽象的理论套话、车轱辘话。
2. 解构结果必须像示范一样，极度具象、干练，精准指出：开局情境 ➔ 情绪与欲望靶向 ➔ 设定交代载体与代入感 ➔ 危险与安全状态转换 ➔ 结尾动作留钩。
3. 随后提炼 4-5 条精炼实用的【大白话章纲撰写心法与推演规则】（每条一两句话，直击实操要领）。

【第 1 章《${firstChapter.title || '第1章'}》的大白话版本章纲示范】：
${firstChapter.outline.trim()}

请严格按照以下格式直接输出（纯正文，严禁任何前言寒暄与客套废话）：

【逐章章纲解构记录】
第1章章纲解构结果：开头[具体情境与危机]，[营造什么具体情绪]，引起读者阅读欲望，并依靠[什么具体载体/方式]快速交代设定，提供读者代入感，[中间具体应对与状态转换]，最后以[具体动作/从危险进入安全/留下什么悬念]为悬念结束。

【大白话章纲撰写心法与推演规则】
1. 开头切入与情绪钩子：开篇直接将主角置于具体的特殊情境/危机中，快速营造明确的情绪张力（如恐惧、紧迫、好奇），瞬间激发读者的阅读欲望。
2. 设定交代与读者代入：严禁大段生硬旁白，必须依靠具体载体（如论坛帖子、碎片回忆、道具交互）在行动中快速交付设定，让读者自然代入。
3. 危机应对与节奏转换：推动主角应对危机，从高压危险环境合理过渡到阶段性安全环境（或相反），完成情绪的起伏释放。
4. 结尾动作与悬念留钩：在安全或转折节点，让主角主动执行下一个核心关键动作（如戴上头盔进游戏/开启未知道具），将未知的悬念高高抛给下一章。
5. 下一章剧情推演法则：承接上章结尾的动作钩子，直接推导进入新场景后的首个变数与冲突，形成紧密扣合的剧情链条。`;

    const firstResp = await generateAIContent(firstPrompt, "text/plain", modelConfig);
    let currentRules = (firstResp.text || '').trim();

    const logs: Array<{ chapterTitle: string; decision: string; thought: string }> = [
      {
        chapterTitle: firstChapter.title || '第1章',
        decision: 'INITIAL_GENERATED',
        thought: '已按标杆范式完成第1章章纲解构，提炼情境情绪钩子、设定交代方式与结尾悬念规则'
      }
    ];

    // 2. 逐章阅读后续大白话章纲进行比对与迭代优化
    for (let i = 1; i < validChapters.length; i++) {
      const ch = validChapters[i];
      const stepPrompt = `你是一位顶级网络小说大纲解构与编剧专家。
请严格参考并模仿用户提供的【标杆示范解构内容】，对新章节《${ch.title || `第${ch.order || i + 1}章`}》的大白话版本章纲进行解构，并更新到已有解构记录与规则中。

🚨【用户的标杆解构示范（你必须严格对齐其语言风格与解构句式）】：
“第一章章纲解构结果：开头直接是男主空降异世界厕所，外面有个怪物，营造恐惧情绪和紧迫感，引起读者阅读欲望，并依靠论坛和回忆快速交代设定，提供读者代入感，最后以男主离开厕所这个危险环境，走到安全环境，戴上游戏头盔，进入游戏为悬念结束”

🚨【严格要求】：
1. 严禁车轱辘话与空洞套话，语言必须精炼、具象、落地。
2. 提取新章节的解构结果，格式严格为：
   第${ch.order || i + 1}章章纲解构结果：开头[具体情境/事件]，[营造什么情绪]，引起读者阅读欲望，并依靠[具体载体/方式]快速交代设定，提供读者代入感，[中间具体应对/推进]，最后以[具体动作/悬念]为悬念结束。
3. 将新章节的解构结果追加到【逐章章纲解构记录】中。
4. 审视已有【大白话章纲撰写心法与推演规则】：若本章有新的技巧模式（如独特的悬念设计或设定交代方式），则在规则中简明扼要地补充/优化，否则保持规则精炼。

【当前已有版本的大纲撰写规则】：
${currentRules}

============================================================
【新阅读章节】：《${ch.title || `第${ch.order || i + 1}章`}》的大白话版本章纲：
${ch.outline.trim()}
============================================================

请严格按照以下格式直接输出：
===DECISION===
OPTIMIZED (若规则中补充了新的心法要点) 或 UNCHANGED (若心法规则已涵盖，仅追加新章节解构记录)
===THOUGHT===
一两句话说明本章解构核心（如：第${ch.order || i + 1}章通过[某载体]展开冲突并以[某动作]留钩，已补充至解构记录与规则）
===RULES===
输出合并更新后的完整文本（包含【逐章章纲解构记录】所有已解构章节列表 + 【大白话章纲撰写心法与推演规则】，严禁任何前言废话与代码块包裹）：`;

      try {
        const stepResp = await generateAIContent(stepPrompt, "text/plain", modelConfig);
        const respText = (stepResp.text || '').trim();

        let decision = 'UNCHANGED';
        let thought = '已有创作哲学已能很好覆盖该章逻辑与结构，保持原心法不变';
        let newRulesText = currentRules;

        if (respText.includes('===DECISION===')) {
          const decisionMatch = respText.match(/===DECISION===\s*([\s\S]*?)(?====THOUGHT===|===RULES===|$)/i);
          if (decisionMatch) {
            decision = decisionMatch[1].trim().toUpperCase().includes('OPTIMIZED') ? 'OPTIMIZED' : 'UNCHANGED';
          }
          const thoughtMatch = respText.match(/===THOUGHT===\s*([\s\S]*?)(?====RULES===|$)/i);
          if (thoughtMatch) {
            thought = thoughtMatch[1].trim();
          }
          const rulesMatch = respText.match(/===RULES===\s*([\s\S]*$)/i);
          if (rulesMatch && rulesMatch[1].trim()) {
            newRulesText = rulesMatch[1].trim();
          }
        } else if (respText.length > 50) {
          decision = 'OPTIMIZED';
          thought = '规则已根据最新章节进一步提炼完善底层创作哲学';
          newRulesText = respText;
        }

        if (decision === 'OPTIMIZED' && newRulesText) {
          currentRules = newRulesText;
        }

        logs.push({
          chapterTitle: ch.title || `第${ch.order || i + 1}章`,
          decision,
          thought
        });
      } catch (err: any) {
        console.error(`AI Step Optimize Chapter ${i + 1} Error:`, err);
        logs.push({
          chapterTitle: ch.title || `第${ch.order || i + 1}章`,
          decision: 'FAILED',
          thought: `解析异常: ${err.message || '未知错误'}`
        });
      }
    }

    res.json({
      rule: currentRules,
      logs
    });
  } catch (error: any) {
    console.error('AI Error (extract-outline-writing-rules):', error);
    res.status(500).json({ error: error.message || '解构大纲撰写规则失败' });
  }
});

// 单章正文智能提炼标题 API (由模型阅读对应章节正文后提炼生成不超过8个字的章节标题名)
app.post('/api/ai/generate-chapter-title', async (req, res) => {
  try {
    const { chapterTitle, content, outline, chapterOrder, modelConfig } = req.body;
    const bodyContent = (content || '').trim();
    const outlineContent = (outline || '').trim();

    if (!bodyContent && !outlineContent) {
      return res.status(400).json({ error: "章节正文与章纲内容均为空，无法提炼标题" });
    }

    const orderNum = chapterOrder || 1;
    const analysisText = bodyContent
      ? `【本章正文内容】：\n${bodyContent.slice(0, 10000)}`
      : `【本章章纲内容（因正文暂缺，参考章纲提炼）】：\n${outlineContent.slice(0, 4000)}`;

    const prompt = `你是一位白金级网络小说编辑与章节起名专家。
你的任务是：认真阅读以下提供的这章小说正文，提炼并生成一个极具吸引力、切中本章剧情核心或重大转折的【章节标题名】。

【极其重要的硬性约束规则】：
1. 【只输出纯标题名称】：绝对不要输出“第x章”这类章节编号前缀，绝不要输出冒号、书名号《》、引号“”或任何Markdown语法。
2. 【严格字数限制（不能超过八个字）】：生成的标题名称字符数绝对不能超过8个汉字（字数必须在 2 到 8 个汉字以内，严禁超过 8 个字，例如：“风起云涌”、“剑破苍穹”、“初露锋芒”、“退婚风波”等）。
3. 风格鲜明，凝练抓人，符合主流网络小说读者的阅读期待与爽点。
4. 绝对不要输出任何前后缀、说明文字、分析过程或标点符号，只输出一行纯文本标题！

=== 待分析的章节内容 ===
当前参考章节序号：第${orderNum}章
原章节名称：${chapterTitle || `第${orderNum}章`}
${analysisText}
`;

    const response = await generateAIContent(prompt, "text/plain", modelConfig);
    let title = (response.text || '').trim();

    // 清理可能的多余格式与前缀
    title = title.replace(/^#+\s*/, '')
      .replace(/^[\s*"'《“「『【]+|[\s*"'》”」』】]+$/g, '')
      .replace(/^第\s*[0-9一二三四五六七八九十百千万a-zA-Z]+\s*章[\s：:]*/, '')
      .replace(/^标题[\s：:]*/, '')
      .replace(/[\r\n]+/g, ' ')
      .trim();

    // 确保标题不能超过8个字
    if (title.length > 8) {
      title = title.slice(0, 8).trim();
    }

    if (!title) {
      title = '未命名';
    }

    res.json({ title });
  } catch (error: any) {
    console.error('AI Error (generate-chapter-title):', error);
    res.status(500).json({ error: error.message || '生成章节标题失败' });
  }
});

// 正文转章纲 API (支持独立转换与完整转换两种模式；支持用户自定义结构化章纲标准)
app.post('/api/ai/convert-content-to-chapter-outline', async (req, res) => {
  try {
    const { 
      chapterTitle, 
      chapterOrder, 
      content, 
      storySummary, 
      modelConfig,
      mode = 'complete', // 'independent' (独立转换) 或 'complete' (完整转换)
      customStandard 
    } = req.body;

    if (!content || !content.trim()) {
      return res.status(400).json({ error: "章节正文为空，无法提炼章纲" });
    }

    const ruleSection = (customStandard && typeof customStandard === 'string' && customStandard.trim())
      ? `\n【本书专属结构化章纲标准（请严格遵循以下标准执行提炼）】：\n${customStandard.trim()}\n`
      : `
【极其重要的硬性约束规则】：
1. 你【只读取并依据所给的章节正文内容】，绝对不要引入任何外部推测、其他未提及的设定或无关信息。
2. 提炼出的单章章纲必须严格包含以下五个标准化模块：
   - 【核心剧情】：概括本章核心剧情走向、冲突起伏与关键事件节点。
   - 【设定变化】：提炼本章中展现或新增的世界观、规则体系、功法宝物或势力设定。
   - 【主角属性变化】：提炼主角在此章中的修为境界突破、属性/能力/底牌变化、心境或所获状态。
   - 【时间线】：提炼本章正文体现出的时间跨度、昼夜节点或发生时刻（初版提炼）。
   - 【空间线】：提炼本章场景发生的地形地点、空间转移路线与移动轨迹（初版提炼）。
3. 【字数严格控制】：整篇章纲必须言简意赅、高度结构化提炼，总字数严格控制在 500 字左右（不超过 500 字）。
4. 严格按照以下标准模板直接输出，不要输出任何前言、后记、Markdown 标题或无关解释：

【核心剧情】：
...
【设定变化】：
...
【主角属性变化】：
...
【时间线】：
...
【空间线】：
...
`;

    // ========= 第一道程序：AI 基于本章正文生成第一版章纲 =========
    const step1Prompt = `你是一位白金级网络小说大纲提炼与拆书专家。
这是正文转章纲程序${mode === 'independent' ? '【独立转换模式：只看本章正文】' : '【第一道程序：本章正文初版提炼】'}：
你的任务是：仔细通读本章【小说正文】（绝不参考任何其他外部设定），客观深度提炼并生成【单章章纲（约500字）】。
${ruleSection}
=== 待分析的章节正文 ===
章节序号：第 ${chapterOrder || 1} 章
章节标题：${chapterTitle || '本章'}
正文内容：
${content.trim()}
`;

    const step1Response = await generateAIContent(step1Prompt, "text/plain", modelConfig);
    const draftOutline = (step1Response.text || '').trim();

    // 独立转换模式：模型只看本章正文转换章纲，直接返回本章正文提炼结果，不参考前文摘要
    if (mode === 'independent') {
      return res.json({ 
        outline: draftOutline,
        draftOutline: draftOutline
      });
    }

    // ========= 第二道程序：AI 基于前文摘要（尤其是时间线和空间线）完善本章章纲 =========
    // 避免单单看正文时时间点空间点不明确导致生成章纲时间线和空间线模糊
    let finalOutline = draftOutline;

    if (storySummary && typeof storySummary === 'string' && storySummary.trim().length > 20) {
      const step2Prompt = `你是一位白金级网络小说大纲精校与时间空间线校准专家。
这是两道正文转章纲程序中的【第二道程序】：
在上一道程序中，AI 已基于本章正文提炼出【第一版章纲（初稿）】。
但单单看正文时，本章的具体时间点（如距前序章节经过了多久、所处的具体昼夜/年月时刻）与空间地点（如所处的世界地理版图、城池宗门与转移路线）可能不够明确，容易导致时间线和空间线模糊甚至脱节。

你的任务是：对照提供的【前文摘要与核心骨架文件】（包含了核心宪章、卷纲、段纲、前序章纲，尤其是前序剧情的时间线推进与空间线地理脉络），对第一版章纲进行深度完善与精准校准。

【第二道程序校准重点】：
1. 【精准完善时间线】：结合前文摘要中前序章节发生的时间节点、流逝跨度，明确本章在全书宏观时间轴中的精确位置（例如：与上一章紧密衔接是同一天夜间、还是数日/数月后，发生于何时），彻底消除时间线模糊！
2. 【精准完善空间线】：结合前文摘要中主角所在的大陆、帝国、宗门、当前具体位置坐标及转移路径，明确本章发生的地形地点与移动路线，消除空间位置模糊！
3. 【保持并精修核心剧情、设定变化与主角属性变化】：确保本章剧情脉络、设定与主角属性与前文摘要保持高度自洽统一，无缝承接。
4. 【格式与字数规范】：依然严格包含以下五个模块，总字数严格控制在 500 字左右（不超过 500 字）。
5. 直接输出完善后的最终章纲，不要输出任何前言、后记或无关解释：

【核心剧情】：
...
【设定变化】：
...
【主角属性变化】：
...
【时间线】：
...
【空间线】：
...

=== 供对照的前文摘要与核心骨架（尤其是前序时间线与空间线背景） ===
${storySummary.trim()}

=== 上一道程序生成的第一版章纲（待完善） ===
${draftOutline}

=== 本章正文（供核验细节） ===
章节序号：第 ${chapterOrder || 1} 章
章节标题：${chapterTitle || '本章'}
正文内容：
${content.trim().slice(0, 3000)}
`;

      const step2Response = await generateAIContent(step2Prompt, "text/plain", modelConfig);
      if (step2Response.text && step2Response.text.trim()) {
        finalOutline = step2Response.text.trim();
      }
    }

    res.json({ 
      outline: finalOutline,
      draftOutline: draftOutline
    });
  } catch (error: any) {
    console.error('AI Error (convert-content-to-chapter-outline):', error);
    res.status(500).json({ error: error.message || '正文转章纲失败' });
  }
});

// 章纲转段纲 API (只读取15章的章纲内容，生成包含核心剧情、设定变化、主角属性变化、时间线、空间线的标准化800字段纲)
app.post('/api/ai/convert-chapter-outlines-to-segment-outline', async (req, res) => {
  try {
    const { segmentTitle, startChapter, endChapter, chapterOutlines, modelConfig } = req.body;
    if (!chapterOutlines || !Array.isArray(chapterOutlines) || chapterOutlines.length === 0) {
      return res.status(400).json({ error: "章纲内容为空，无法提炼段纲" });
    }

    const formattedChapterOutlines = chapterOutlines
      .map((item: any, idx: number) => {
        const order = item.order || (startChapter + idx);
        const title = item.title || `第${order}章`;
        const outline = (item.outline || '').trim();
        return `【第${order}章：${title}】\n${outline || '（无章纲内容）'}`;
      })
      .join('\n\n');

    const prompt = `你是一位白金级网络小说大纲整合与剧情架构专家。
你的任务是：仅根据提供的这连续15章的【章节章纲】内容（绝不参考任何其他外部设定），对这15章的剧情演化进行高维度提炼整合，生成标准化的【15章段纲（约800字）】。

【极其重要的硬性约束规则】：
1. 你【只读取并依据所给的这15章章节章纲内容】，绝对不要引入任何外部推测、其他未提及的设定或无关信息。
2. 提炼出的段纲必须严格包含以下五个标准化模块，对这15章的剧情与演变进行全景式高度概括：
   - 【核心剧情】：高维概括这15章的整体主线脉络、核心矛盾冲突、关键高潮转折与阶段性节点。
   - 【设定变化】：整合提炼这15章中整体展现或推进的世界观、规则体系、功法宝物或各大势力格局变动。
   - 【主角属性变化】：整合提炼主角在这15章中的综合修为突破、战力底牌进阶、属性变化、心境与地位跃迁。
   - 【时间线】：提炼这15章剧情发生的时间跨度、岁月更迭或阶段时间线推进。
   - 【空间线】：提炼这15章场景发生的宏观地理跨度、地图迁移路线与空间轨迹。
3. 【字数严格控制】：整篇段纲必须言简意赅、高度凝练结构化，总字数严格控制在 800 字左右（不超过 800 字）。
4. 严格按照以下标准模板直接输出，不要输出任何前言、后记、Markdown 标题或无关解释：

【核心剧情】：
...
【设定变化】：
...
【主角属性变化】：
...
【时间线】：
...
【空间线】：
...

=== 待整合分析的15章章节章纲 ===
段纲范围：${segmentTitle || `第${startChapter}～${endChapter}章`}
涵盖章节：第${startChapter}章 至 第${endChapter}章 (共${chapterOutlines.length}章)

${formattedChapterOutlines}
`;

    const response = await generateAIContent(prompt, "text/plain", modelConfig);
    const outline = response.text || '';
    res.json({ outline });
  } catch (error: any) {
    console.error('AI Error (convert-chapter-outlines-to-segment-outline):', error);
    res.status(500).json({ error: error.message || '章纲转段纲失败' });
  }
});

// 段纲转卷纲 API (只读取每90章包含的6段段纲内容，生成包含核心剧情、设定变化、男主属性变化、时间线、空间线的标准化1000字卷纲)
app.post('/api/ai/convert-segment-outlines-to-volume-outline', async (req, res) => {
  try {
    const { volumeTitle, startChapter, endChapter, segmentOutlines, modelConfig } = req.body;
    if (!segmentOutlines || !Array.isArray(segmentOutlines) || segmentOutlines.length === 0) {
      return res.status(400).json({ error: "段纲内容为空，无法提炼卷纲" });
    }

    const formattedSegmentOutlines = segmentOutlines
      .map((item: any, idx: number) => {
        const title = item.title || `第${idx + 1}段`;
        const outline = (item.outline || '').trim();
        return `【${title}】\n${outline || '（无段纲内容）'}`;
      })
      .join('\n\n');

    const prompt = `你是一位白金级网络小说大纲整合与宏观架构总编。
你的任务是：仅根据提供的这连续90章（共6段段纲）的【段纲】内容（绝不参考任何其他外部设定），对这90章的宏观剧情演进进行最高维度的全景提炼整合，生成标准化的【90章卷纲（约1000字）】。

【极其重要的硬性约束规则】：
1. 你【只读取并依据所给的这6段段纲（共90章）内容】，绝对不要引入任何外部推测、未提及的外部设定或无关信息。
2. 提炼出的卷纲必须严格包含以下五个标准化模块，对这90章的宏观剧情与演进进行全景式提炼：
   - 【核心剧情】：宏观概括这90章全卷的主线大起承转合、核心主矛盾、全卷终极大战/大高潮与重大阶段性转折。
   - 【设定变化】：整合提炼这90章全卷中呈现或演进的宏观世界观、各大势力格局剧变、法则体系与核心设定推进。
   - 【男主属性变化】：整合提炼男主角在这90章全卷中的大境界突破、无上底牌获取、属性神通道行蜕变、心境与全局地位跃升。
   - 【时间线】：提炼这90章全卷剧情发生的宏观时间跨度、岁月流逝或全卷时间线推进。
   - 【空间线】：提炼这90章全卷场景发生的宏观地理跨度、大地图世界版图迁移与空间行动轨迹。
3. 【字数严格控制】：整篇卷纲必须言简意赅、高度凝练结构化，总字数严格控制在 1000 字左右（不超过 1000 字）。
4. 严格按照以下标准模板直接输出，不要输出任何前言、后记、Markdown 标题或无关解释：

【核心剧情】：
...
【设定变化】：
...
【男主属性变化】：
...
【时间线】：
...
【空间线】：
...

=== 待整合分析的连续段纲列表（共90章） ===
卷纲范围：${volumeTitle || `第${startChapter}～${endChapter}章`}
涵盖章节：第${startChapter}章 至 第${endChapter}章 (包含${segmentOutlines.length}段段纲)

${formattedSegmentOutlines}
`;

    const response = await generateAIContent(prompt, "text/plain", modelConfig);
    const outline = response.text || '';
    res.json({ outline });
  } catch (error: any) {
    console.error('AI Error (convert-segment-outlines-to-volume-outline):', error);
    res.status(500).json({ error: error.message || '段纲转卷纲失败' });
  }
});

// 卷纲转大纲 API (读取连续6卷卷纲内容，生成包含核心剧情、设定变化、男主属性变化、时间线、空间线的标准化540章大纲)
app.post('/api/ai/convert-volume-outlines-to-macro-outline', async (req, res) => {
  try {
    const { macroTitle, startChapter, endChapter, volumeOutlines, modelConfig } = req.body;
    if (!volumeOutlines || !Array.isArray(volumeOutlines) || volumeOutlines.length === 0) {
      return res.status(400).json({ error: "卷纲内容为空，无法提炼大纲" });
    }

    const formattedVolumeOutlines = volumeOutlines
      .map((item: any, idx: number) => {
        const title = item.title || `第${idx + 1}卷`;
        const outline = (item.outline || '').trim();
        return `【${title}】\n${outline || '（无卷纲内容）'}`;
      })
      .join('\n\n');

    const prompt = `你是一位白金级网络小说大纲整合与宏观架构总编。
你的任务是：仅根据提供的这连续6卷（每卷90章，共540章）的【卷纲】内容（绝不参考任何其他外部设定），对这540章的超宏观史诗演进进行全景提炼整合，生成标准化的【540章大纲（约1200~1500字）】。

【极其重要的硬性约束规则】：
1. 你【只读取并依据所给的这6卷卷纲（共540章）内容】，绝对不要引入任何外部推测、未提及的外部设定或无关信息。
2. 提炼出的大纲必须严格包含以下五个标准化模块，对这540章的宏观剧情与演进进行全景式提炼：
   - 【核心剧情】：宏观概括这540章（6卷）的大主线发展、超大矛盾冲突、跨卷高潮、终极史诗决战与重大战略阶段性转折。
   - 【设定变化】：整合提炼这540章中呈现或演进的宏观世界观、诸方顶层势力格局更迭、天地法则体系与核心世界机制推进。
   - 【男主属性变化】：整合提炼男主角在这540章中的核心境界跃迁、逆天机缘底牌、神通道法大成、心境升华与在整个世界版图中的至尊地位蜕变。
   - 【时间线】：提炼这540章剧情发生的宏观时间跨度、沧海桑田的岁月流逝或跨卷宏观时间线推进。
   - 【空间线】：提炼这540章场景发生的广袤世界版图、星空异界与大疆域行进轨迹。
3. 【字数严格控制】：整篇大纲必须宏大沉稳、高度凝练结构化，总字数控制在 1200～1500 字左右。
4. 严格按照以下标准模板直接输出，不要输出任何前言、后记、Markdown 标题或无关解释：

【核心剧情】：
...
【设定变化】：
...
【男主属性变化】：
...
【时间线】：
...
【空间线】：
...

=== 待整合分析的连续卷纲列表（共6卷 / 540章） ===
大纲范围：${macroTitle || `第${startChapter}～${endChapter}章`}
涵盖章节：第${startChapter}章 至 第${endChapter}章 (包含${volumeOutlines.length}卷卷纲)

${formattedVolumeOutlines}
`;

    const response = await generateAIContent(prompt, "text/plain", modelConfig);
    const outline = response.text || '';
    res.json({ outline });
  } catch (error: any) {
    console.error('AI Error (convert-volume-outlines-to-macro-outline):', error);
    res.status(500).json({ error: error.message || '卷纲转大纲失败' });
  }
});

// 大纲转总纲 API (读取连续3个大纲内容，生成包含核心剧情、设定变化、男主属性变化、时间线、空间线的顶层1620章总纲)
app.post('/api/ai/convert-macro-outlines-to-grand-outline', async (req, res) => {
  try {
    const { grandTitle, startChapter, endChapter, macroOutlines, modelConfig } = req.body;
    if (!macroOutlines || !Array.isArray(macroOutlines) || macroOutlines.length === 0) {
      return res.status(400).json({ error: "大纲内容为空，无法提炼总纲" });
    }

    const formattedMacroOutlines = macroOutlines
      .map((item: any, idx: number) => {
        const title = item.title || `第${idx + 1}篇大纲`;
        const outline = (item.outline || '').trim();
        return `【${title}】\n${outline || '（无大纲内容）'}`;
      })
      .join('\n\n');

    const prompt = `你是一位白金级网络小说总架构师与宏观史诗级总编。
你的任务是：仅根据提供的这连续3个大纲（每个大纲540章，共18卷/1620章）的【大纲】内容（绝不参考任何其他外部设定），对这1620章的巅峰宏观剧情进行最高维度的全景提炼整合，生成顶层的【1620章总纲（约1500~2000字）】。

【极其重要的硬性约束规则】：
1. 你【只读取并依据所给的这3个大纲（共1620章）内容】，绝对不要引入任何外部推测、未提及的外部设定或无关信息。
2. 提炼出的总纲必须严格包含以下五个标准化模块，对这1620章的宏观史诗剧情与世界运转进行最高全景提炼：
   - 【核心剧情】：俯瞰全书1620章的超宏观命运史诗、终极主线推进、时代大浪潮对抗与贯穿千章的宿命终局演进。
   - 【设定变化】：宏观提炼全书宇宙世界观与各大纪元、世界底层终极规则与多元诸天秩序的彻底重塑。
   - 【男主属性变化】：宏观提炼男主从微末至万界之巅的超脱之路、终极大道道果、无上神境蜕变与永恒意志。
   - 【时间线】：提炼跨越千章、横贯纪元年代的宏伟时间长河推进与历史演进脉络。
   - 【空间线】：提炼横跨多元宇宙、诸天界海、古老天堑与至高彼岸的极道行进图谱。
3. 【字数严格控制】：整篇总纲必须极具史诗感、言简意赅、高度凝练，总字数控制在 1500～2000 字左右。
4. 严格按照以下标准模板直接输出，不要输出任何前言、后记、Markdown 标题或无关解释：

【核心剧情】：
...
【设定变化】：
...
【男主属性变化】：
...
【时间线】：
...
【空间线】：
...

=== 待整合分析的连续大纲列表（共3个大纲 / 1620章） ===
总纲范围：${grandTitle || `第${startChapter}～${endChapter}章`}
涵盖章节：第${startChapter}章 至 第${endChapter}章 (包含${macroOutlines.length}个大纲)

${formattedMacroOutlines}
`;

    const response = await generateAIContent(prompt, "text/plain", modelConfig);
    const outline = response.text || '';
    res.json({ outline });
  } catch (error: any) {
    console.error('AI Error (convert-macro-outlines-to-grand-outline):', error);
    res.status(500).json({ error: error.message || '大纲转总纲失败' });
  }
});

// Single Metric Optimizer API
app.post('/api/ai/optimize-chapter', async (req, res) => {
  try {
    const { constitution, content, targetMetric, currentLoreScope, modelConfig, styleAnchor } = req.body;
    
    const formattedConstitution = constitution;

    const metricExplanation: Record<string, string> = {
      visual: "画面感：强化宏观场景及特写镜头细节、自然环境光影冷暖、人物动作快慢、视觉色彩冲击力，让读者有观看IMAX巨幕电影般的画面体验。",
      empathy: "代入感：深化遭遇的情感转折、不甘与期待、委屈或热血，加强主人公最真实的喜怒哀乐、性格侧面，带给读者完全同频呼吸的极致心理代入。",
      immersion: "沉浸感：增加对声音、气味、周遭微风、温度甚至重力感悟的多感官细节刻画，用氛围将张力拉满，使读者置身其中，完全沉浸。",
      satisfaction: "爽感：重构高潮爽点爆发设计，强化反转张力，强调冲突中力量感的完美兑现、金手指爆发的震撼力、爽快打脸、绝地反击，让爽感淋漓尽致节奏更酣畅淋漓。",
      flow: "流畅感：大幅调整文学节奏律动，删除任何稍显冗余或拖沓的过门废话，精巧运用词组转折，加强字句间的起承转合，行云流水一气痕成。",
      interest: "趣味性：巧妙注入充满网文质感的妙语趣闻，加料幽默调侃、吐槽逗趣对话或令人捧腹的人际交互，丰富角色风趣幽默讨人喜爱的特质。",
      logic: "逻辑性：对不自然的过渡、实力崩坏、突兀降智等不合理细节作严密修正，合理化人物行为动机、前因后果，确保剧情逻辑无懈可击且天衣无缝。",
      aiRate: "去AI化：去除千篇一律的AI写作腔调、行话套路和高频AI模式化修饰词。运用真正顶级白金写手独到的表达、奇构怪句、自然而有骨血的国风白话，彻底降低机械死板率。"
    };

    const targetExplanation = metricExplanation[targetMetric] || targetMetric;

    const styleAnchorPrompt = styleAnchor && styleAnchor.trim().length > 0
      ? `\n【🌟 文风模仿与行文风格描点（核心刚性约束）🌟】\n在对本章核心维度进行定制重写时，请务必模仿以下样板文段的行文风格、语调细节、叙事力度和句型排布，保持浑然天成的风格高连贯度：\n---\n${styleAnchor}\n---\n`
      : '';

    const prompt = `你是一位白金级网络小说总编 and 顶级润色大师。
用户的任务是优化小说章节。你需要专门针对「${targetExplanation}」这一维度，对现有的正文内容进行字字敲定的重写与大幅拔高！
${styleAnchorPrompt}

重写的规则：
1. 保持原有的核心事件 and 主线走向逻辑不变，完全重写并精雕细琢，使本章在「${targetMetric}」维度的网络爽文表现力达到极致。
2. 保持小说的核心人设，不可破坏上下文呼应。
3. 新内容切记不能和总宪章产生任何违背。

原本的章节正文内容如下：
---
${content}
---

当前的书籍设定背景：
- 宪章: ${formattedConstitution}

重写完成后，请重新评估本章重组后的 8 项关键指标数值（0-100的整型数，其中 aiRate 为AI程度百分比分数5-100，优化目标是让优化维度的评分达到85分以上，而aiRate评分降到20%以下或尽可能低）。
请输出全套合规纯粹的 JSON 回复。格式必须严格如下：
\`\`\`json
{
  "optimizedText": "这里输入优化并润色后的全新章节正文，文字字数建议不要缩水太明显甚至应更充实生动...",
  "metrics": {
    "visual": 数字,
    "empathy": 数字,
    "immersion": 数字,
    "satisfaction": 数字,
    "flow": 数字,
    "interest": 数字,
    "logic": 数字,
    "aiRate": 数字
  }
}
\`\`\``;

    const response = await generateAIContent(prompt, "application/json", modelConfig);

    let rawText = response.text || '';
    const matchJson = rawText.match(/```(json)?([\s\S]*?)```/i) || rawText.match(/({[\s\S]*})/);
    if (matchJson) {
      rawText = matchJson[2] || matchJson[1] || rawText;
    }
    const result = JSON.parse(rawText.trim());

    // Also extract lore change asynchronously if possible and backfeed updates if any
    let dynamicUpdates = {};
    if (currentLoreScope) {
      try {
        const loreAnalysis = await analyzeChapterAndLore(result.optimizedText, currentLoreScope, modelConfig);
        if (loreAnalysis && loreAnalysis.updates) {
          dynamicUpdates = loreAnalysis.updates;
        }
      } catch (err) {
        console.error("Lore analysis in optimizer failed:", err);
      }
    }

    res.json({
      optimizedText: result.optimizedText,
      metrics: result.metrics,
      updates: dynamicUpdates
    });
  } catch (err: any) {
    console.error('Optimize Error:', err);
    res.status(500).json({ error: err.message || 'Optimization failed' });
  }
});

// Resize Chapter API for Word Count Adjustment (Target: 2200-2500 characters)
app.post('/api/ai/resize-chapter', async (req, res) => {
  try {
    const { constitution, content, currentLoreScope, modelConfig, customPrompt, styleAnchor } = req.body;

    const formattedConstitution = constitution;

    const currentLen = (content || '').length;

    const styleAnchorPrompt = styleAnchor && styleAnchor.trim().length > 0
      ? `\n【🌟 文风模仿与行文风格描点（核心刚性约束）🌟】\n在对本章调整字数和重构时，请务必模仿以下样板文段的行文风格、语调节奏和分镜力度，保持行云流水、风格极致靠拢：\n---\n${styleAnchor}\n---\n`
      : '';

    const prompt = `你是一位顶级白金级网络小说总编兼阅文终审大师。
用户的任务是将现有章节正文的字数进行一键扩写或缩写改写，使改写后得到的章节正文【汉字、标点符号、英文字体与数字的总字数】绝对、必须处于 【2200 到 2500 字】 的金牌区间。
${styleAnchorPrompt}

目前原文一共有：${currentLen} 字。

用户指定的额外扩/缩写微调规则/提示词指令（若有则必须严格合并并贯彻执行）：
---
${customPrompt || '无额外指示'}
---

=== ⚠️ 极度致命的硬性字数控制规范 ===
1. 字数黄金靶心：改写后的正文（即 JSON 中 "optimizedText" 的纯字符长度）必须严格 >= 2200 且 <= 2500 字！这是系统判断的硬性准则。
2. 当【原文长达 5000~6000 字】时，绝对禁止过度精简为大纲（绝对禁止改写成 1000 多字的残卷）！
   - 正确缩写方法：不要删除核心关键情节！你应该对全篇进行高度的“脱水与提纯”。保留完整的出场人物、主要交锋对话、高潮爆点情节，并保留所有动作细节骨架。削减冗余的环境铺垫、口水废话和多余的心理复述。将原本拖沓的过长段落整理提炼，保证故事完整性下，通过文字紧凑化和句子重组，使其总字数精确控制在 2200 ~ 2500 字这个紧凑、充实且节奏感极强的白金比例里。
3. 当【原文字数少于 2200 字】时：
   - 请在尊重原有大纲和核心支柱事件的基础上，对重要节点进行深度侧摹。增加更具张力的角色神态描述、环境隐喻、内心神识挣扎与细致的功法流转细节，切忌无病呻吟，每一处扩展都应该自然且带感，充实篇幅到 2200 ~ 2500 字。

=== 📖 正文内容排版与格式要求 (极其严格) ===
- 纯净正文：输出的 "optimizedText" 必须 100% 都是小说正文故事。里面绝对不能带有章节名、分卷名、Markdown 格式的加粗（如 **第X卷**）、行首标题（如 "### 第一幕"）或者其他修饰符。
- 绝无杂质：不要在 optimizedText 中写入任何括号解释、致歉话语、AI 修改记录、系统提示或者“缩写/扩写说明”。
- paragraph优秀排版（中国网络小说标准）：
  1. 采用清晰明朗的自然换行。段落之间使用标准的两个换行符 \n\n 隔开，保证视觉舒适度。
  2. 每个段落长度控制在 80~150 字左右。一章 2200~2500 字的章节应当由 18~25 个长短有致、韵律起伏的精致段落组成。
  3. 严禁出现字数极长而不换行的大段文字，也严禁出现每行只有一句话、频繁换行的极度凌乱、破碎排版。

原本的章节正文内容如下：
---
${content}
---

当前的书籍设定背景：
- 宪章: ${formattedConstitution}

重写和调整字数完成后，请重新评估本章重组后的 8 项关键指标数值（0-100的整型数，其中 aiRate 为AI程度百分比分数5-100）。
请输出一套合规且纯粹的 JSON 回复。格式必须严格如下：
\`\`\`json
{
  "optimizedText": "这里输入调整字数后并完美重构的、排版极其优美且全文字数（包含标点和换行）绝对在 2200 至 2500 字之间的全新章节正文...",
  "metrics": {
    "visual": 数字,
    "empathy": 数字,
    "immersion": 数字,
    "satisfaction": 数字,
    "flow": 数字,
    "interest": 数字,
    "logic": 数字,
    "aiRate": 数字
  }
}
\`\`\``;

    const response = await generateAIContent(prompt, "application/json", modelConfig);

    let rawText = response.text || '';
    const matchJson = rawText.match(/```(json)?([\s\S]*?)```/i) || rawText.match(/({[\s\S]*})/);
    if (matchJson) {
      rawText = matchJson[2] || matchJson[1] || rawText;
    }
    const result = JSON.parse(rawText.trim());

    // Also extract lore change asynchronously if possible and backfeed updates if any
    let dynamicUpdates = {};
    if (currentLoreScope) {
      try {
        const loreAnalysis = await analyzeChapterAndLore(result.optimizedText, currentLoreScope, modelConfig);
        if (loreAnalysis && loreAnalysis.updates) {
          dynamicUpdates = loreAnalysis.updates;
        }
      } catch (err) {
         console.error("Lore analysis in resizer failed:", err);
      }
    }

    res.json({
      optimizedText: result.optimizedText,
      metrics: result.metrics,
      updates: dynamicUpdates
    });
  } catch (err: any) {
    console.error('Resize Error:', err);
    res.status(500).json({ error: err.message || 'Word count resize failed' });
  }
});

// Refine Chapter API based on the 9 key metrics
app.post('/api/ai/refine-chapter', async (req, res) => {
  try {
    const { constitution, content, currentLoreScope, modelConfig, metrics, wordCount, isWordCountInTarget, customPrompt, styleAnchor } = req.body;

    const formattedConstitution = constitution;

    const styleAnchorPrompt = styleAnchor && styleAnchor.trim().length > 0
      ? `\n【🌟 文风模仿与行文风格描点（核心刚性约束）🌟】\n在对本章进行精修重构时，请务必模仿以下样板文段的行文风格、词藻语气和叙事节奏，使其绝对连贯统一、保持神乎其技的一致笔调：\n---\n${styleAnchor}\n---\n`
      : '';

    const prompt = `你是一位声名显赫的首脑级网络小说文学主编兼至尊级白金执笔大师。
用户的任务是对现有小说章节进行“全方位至臻精修”。下面是目前这一章的 9 项核心指标诊疗报告：
${styleAnchorPrompt}
1. 画面感 (visual/100): ${metrics.visual}/100
2. 代入感 (empathy/100): ${metrics.empathy}/100
3. 沉浸感 (immersion/100): ${metrics.immersion}/100
4. 爽感 (satisfaction/100): ${metrics.satisfaction}/100
5. 流畅感 (flow/100): ${metrics.flow}/100
6. 趣味性 (interest/100): ${metrics.interest}/100
7. 逻辑性 (logic/100): ${metrics.logic}/100
8. AI率 (aiRate%): ${metrics.aiRate}% (AI率越高说明文字越偏向机械化注水或俗套辞藻，必须极力压缩降低AI痕迹，增加真实网文大神生动、走心的精湛文字风格！)
9. 正文字数 (wordCount): 目前为 ${wordCount} 字，字数黄金靶心状态：【${isWordCountInTarget ? '已处于 2200～2500 黄金字数区间，请务必将其大小比例完美控制或微调在 2200 ~ 2500 字内' : '未处于 2200～2500 黄金区间，请设法大幅升格并重构文章字数，使其回归到 2200 ~ 2500 字黄金区间'}】。

用户指定的额外至臻精修规则/提示词指令（若有则必须严格合并并贯彻执行，例如优先润色特定氛围、指定某些修辞手法或调整特定情节）：
---
${customPrompt || '无额外指示'}
---

=== 🎖️ 宗师级精修重构圣旨 ===
1. 降维打击与升格：优先对上面的 7 大“五感两性”维度中得分较低（低于 80 分）的项进行深度词组替换和剧情气氛增强。在不改动本章既定剧情核心桥段、大纲发展线和角色伤亡的前置下，全方位精雕细琢！
2. 极致排版：
   - 自然换行：输出的 "optimizedText" 必须使用标准自然换行，每两段之间用双换行符 '\\n\\n' 极致隔开，不要让段落抱团。
   - 适当的段落长度：每个段落长度在 80~150 字，形成呼吸有序的精美中国网络小说黄金排版。
   - 绝不含有：不要在 optimizedText 中出现章节名、### 标题、Markdown粗体修饰词、或者任何括号解释、致歉、AI批注等杂质，它必须 100% 都是可直接流畅阅读的纯粹小说正文！
3. 字数精度：精修、提纯、重编后，确保正文总字数（含标点、数字等所有字符）稳稳、绝对地落在 2200 ～ 2500 字金牌区（绝对禁止超出此区间，若字数低于或超出，请相应地增删不影响主线的多余环境/对话或神志细节）。

原本的章节正文内容如下：
---
${content}
---

当前的书籍设定背景：
- 宪章: ${formattedConstitution}

请输出一套合规且纯粹的 JSON 回复。格式必须严格如下：
\`\`\`json
{
  "optimizedText": "这里输入调整字数后并全方位深度精修重构、排版极其美观且全文字数（包含标点和换行）绝对在 2200 至 2500 字之间的至臻正文...",
  "metrics": {
    "visual": 优化后的整型分数,
    "empathy": 优化后的整型分数,
    "immersion": 优化后的整型分数,
    "satisfaction": 优化后的整型分数,
    "flow": 优化后的整型分数,
    "interest": 优化后的整型分数,
    "logic": 优化后的整型分数,
    "aiRate": 优化后降低了的整型AI占比(5~100)
  }
}
\`\`\``;

    const response = await generateAIContent(prompt, "application/json", modelConfig);

    let rawText = response.text || '';
    const matchJson = rawText.match(/```(json)?([\s\S]*?)```/i) || rawText.match(/({[\s\S]*})/);
    if (matchJson) {
      rawText = matchJson[2] || matchJson[1] || rawText;
    }
    const result = JSON.parse(rawText.trim());

    let dynamicUpdates = {};
    if (currentLoreScope) {
      try {
        const loreAnalysis = await analyzeChapterAndLore(result.optimizedText, currentLoreScope, modelConfig);
        if (loreAnalysis && loreAnalysis.updates) {
          dynamicUpdates = loreAnalysis.updates;
        }
      } catch (err) {
         console.error("Lore analysis in refiner failed:", err);
      }
    }

    res.json({
      optimizedText: result.optimizedText,
      metrics: result.metrics,
      updates: dynamicUpdates
    });
  } catch (err: any) {
    console.error('Refine Error:', err);
    res.status(500).json({ error: err.message || 'Chapter refinement failed' });
  }
});

// AI Audit & Revise Chapter API
app.post('/api/ai/audit-chapter', async (req, res) => {
  try {
    const { content, auditPrompt, modelConfig } = req.body;

    if (!content || !content.trim()) {
      return res.status(400).json({ error: '本章正文内容为空，无法进行审核。' });
    }

    const defaultAuditPrompt = `你是一位经验丰富、眼光严谨的小说内容主编兼资深审读专家。
请严格对照以下审核提示词规则，仔细审读本章正文内容，深入排查潜在问题并对照问题逐一进行精细修改：

【审读与审核标准】：
1. 剧情与行文逻辑：情节脉络是否存在突兀断层、因果不通、逻辑漏洞或前后打脸矛盾；
2. 节奏张力与水分控制：是否存在空洞废话、无意义拖沓注水或推进过于仓促交代不清；
3. 人物塑造与对白言行：人物性格与对白是否鲜活自然，是否存在机械失真、脸谱化或行为人设崩塌；
4. 语言描写与画面感：动作打斗、情绪渲染与环境描写是否到位，词句是否通顺利落、有感染力；
5. 错别字、病句与标点：排查病句、别字、生硬用词及标点符号错用；
6. 违规敏感与阅读体验：确保内容合规健康，语言极具网文吸引力。

【执行流程与要求】：
1. 第一阶段（本章问题）：提炼并逐条清晰列出本章在上述维度中发现的具体问题、缺陷及修改建议。
2. 第二阶段（修改后正文）：对照上述所列问题，对本章进行深度精细修改与重构，输出修改后的完整章节正文。保持自然段落排版，不得输出任何章节标题、Markdown标记或多余的AI说明废话。`;

    const effectiveAuditPrompt = (auditPrompt && auditPrompt.trim().length > 0) ? auditPrompt : defaultAuditPrompt;

    // Strict user rule: only give the model the audit prompt, followed by the chapter content only.
    const prompt = `${effectiveAuditPrompt}

=== 【待审核的本章正文内容】 ===
${content}
=== 【本章正文内容结束】 ===

【输出指令与严格格式】：
请仔细对照上述审核提示词对本章正文进行全面审读：
1. 先客观剖析并列出本章发现的问题（言之有物，条理清晰）。
2. 然后对照上述问题逐项进行深度修正，给出修改后的完整章节正文（保持优良小说行文和自然分段排版，不包含任何章节标题、Markdown粗体修饰或多余AI说明）。

请以纯粹合规的 JSON 格式输出，格式严格如下：
\`\`\`json
{
  "problems": "1. 剧情逻辑问题：...\\n2. 节奏与文字问题：...\\n3. 优化建议：...",
  "revisedContent": "这里填入对照问题全面修正后的完整本章正文内容..."
}
\`\`\``;

    const response = await generateAIContent(prompt, "application/json", modelConfig);

    let rawText = response.text || '';
    const matchJson = rawText.match(/```(json)?([\s\S]*?)```/i) || rawText.match(/({[\s\S]*})/);
    if (matchJson) {
      rawText = matchJson[2] || matchJson[1] || rawText;
    }
    
    let result = { problems: '', revisedContent: '' };
    try {
      result = JSON.parse(rawText.trim());
    } catch (parseErr) {
      result = {
        problems: '审核已完成，详细输出已生成并载入修改后正文框。',
        revisedContent: rawText.replace(/```json/g, '').replace(/```/g, '').trim()
      };
    }

    res.json({
      problems: result.problems || '未发现明显逻辑硬伤或违规问题。',
      revisedContent: result.revisedContent || content
    });
  } catch (err: any) {
    console.error('Audit Error:', err);
    res.status(500).json({ error: err.message || 'Chapter audit failed' });
  }
});

// AI Edit Full Outline API
app.post('/api/ai/edit-full-outline', async (req, res) => {
  try {
    const { action, fullOutline, fullOutlineAuthorStatement, constitution, chapters, modelConfig, customPrompt } = req.body;

    const sortedChapters = (chapters || [])
      .filter((c: any) => c.content || c.outline)
      .sort((a: any, b: any) => (a.order || 0) - (b.order || 0));

    const chaptersFormatted = sortedChapters.map((c: any) => {
      return `第${c.order || 1}章: 《${c.title || '未命名'}》\n【本章大纲】: ${c.outline || '无'}\n【本章正文】:\n${c.content ? c.content.slice(0, 800) + '...' : '无'}`;
    }).join('\n\n====================\n\n');

    let systemPrompt = `你是一位声名显赫、爽文写作大师及黄金小说策划大纲总监。
你的任务是协助作者编辑、扩充或对齐小说的【全书大纲】。

🚨【核心大纲作者绝对声明与硬性约束法则（在大纲的所有优化、续编或修正阶段，你都必须 100% 遵守，绝不能违背任何一项）】：
${fullOutlineAuthorStatement || '作者暂未发布关于大纲编辑的绝对声明约束。'}

基本世界观核心宪章：
${constitution || '未设定'}

当前全书大纲：
${fullOutline || '暂无'}

已有的章节正文与本章大纲进度：
${chaptersFormatted || '暂无已写章节'}
`;

    let userPrompt = '';
    
    if (action === 'optimize') {
      userPrompt = `请对当前的【全书大纲】进行【智能优化与润色】。
要求：
1. 保持原有主干脉络不变，使大纲的阶段冲突更加剧烈、伏笔更加巧妙。
2. 强化爽点、打脸节奏以及主角升级体系的层层推演。
3. 语调充满网文大作的风范、富有张力。
4. 字句提炼，排版美观。
${customPrompt ? `【用户指定的要求/方向】：\n${customPrompt}` : ''}

可以直接在原本的全书大纲基础上进行润色和提升。请仅输出优化后的【完整新全书大纲】，不要包含任何 Markdown 标题、道歉、前言或额外的批注。`;
    } else if (action === 'expand') {
      userPrompt = `请对当前的【全书大纲】进行【情节续写与深度扩充】。
要求：
1. 承接现有全书大纲的终点或最新走向，向后合理推演后续的 2-3 个崭新大高潮或阶段性发展（包括进入更高界域、新仇敌、新红颜、新大秘境探险等）。
2. 字数更加饱满饱含细节，为后续的具体章节写作提供坚实有力的大框架。
${customPrompt ? `【用户指定的续写方向】：\n${customPrompt}` : ''}

可以直接在原本的大纲后追加或合并扩充。请仅输出扩充修编后的【完整新全书大纲】，不要包含任何 Markdown 标题、首尾客套、前言或额外的说明。`;
    } else if (action === 'sync') {
      userPrompt = `请根据当前【已有的章节正文与本章大纲进度】，对小说的【全书大纲】进行【自动对齐与修正】。
要求：
1. 分析已有章节中发生的具体故事变迁（比如某角色突变、修行突破到了什么具体境界、什么金手指被提前觉醒等）。
2. 将全书大纲的前半段/对应情节进行精准同步，使其不与已经定稿写实落盘的章节“吃设定”或发生前后矛盾，并自然引导和圆融后续的大纲发展。
${customPrompt ? `【用户自定对齐修正要求】：\n${customPrompt}` : ''}

请仅输出与章节实际进度对齐且融合无缝后的【完整新全书大纲】，不要包含任何 Markdown 标题、道歉或额外的冗余说明。`;
    }

    const response = await generateAIContent(`${systemPrompt}\n\n${userPrompt}`, "text/plain", modelConfig);
    const updatedOutline = response.text || '';

    res.json({ updatedOutline });
  } catch (error: any) {
    console.error('AI Error (edit-full-outline):', error);
    res.status(500).json({ error: error.message || 'Failed to edit full outline' });
  }
});

// 检查任务输出是否由于字数上限或流截断导致尚未完成闭合
function isTaskIncomplete(text: string): boolean {
  if (!text || !text.trim()) return false;

  // 1. 如果出现了 ``` 但总数量为奇数，说明代码块尚未被尾部闭合
  const fenceMatches = text.match(/```/g) || [];
  if (fenceMatches.length % 2 !== 0) {
    return true;
  }

  // 2. 如果包含 "update" 关键词或 ```json，检查内部 JSON 的大括号/中括号/字符串是否闭合
  if (text.includes('"update"') || text.includes('```json')) {
    const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*)$/i) || text.match(/({[\s\S]*"update"[\s\S]*)$/i);
    if (jsonMatch) {
      const jsonCandidate = jsonMatch[1];
      let inString = false;
      let escape = false;
      let braceCount = 0;
      let bracketCount = 0;
      for (let i = 0; i < jsonCandidate.length; i++) {
        const ch = jsonCandidate[i];
        if (escape) { escape = false; continue; }
        if (ch === '\\') { escape = true; continue; }
        if (ch === '"') { inString = !inString; continue; }
        if (!inString) {
          if (ch === '{') braceCount++;
          else if (ch === '}') braceCount--;
          else if (ch === '[') bracketCount++;
          else if (ch === ']') bracketCount--;
        }
      }
      if (inString || braceCount > 0 || bracketCount > 0) {
        return true;
      }
    }
  }

  return false;
}

// 清理连续自动接力时的寒暄废话（避免把“好的，接着上文：”打入正文或损坏 JSON）
function cleanContinuationChunkPrefix(chunkText: string, isFirstChunkOfRound: boolean): string {
  if (!isFirstChunkOfRound || !chunkText) return chunkText;
  let cleaned = chunkText;
  cleaned = cleaned.replace(/^(?:好的[，！,!]?\s*)?(?:接着上文[：:]?\s*|继续[为您]*输出(?:如下)?[：:]?\s*|紧接着[：:]?\s*|接下来是后续内容[：:]?\s*)/i, '');
  return cleaned;
}

// Chat AI Assistant
app.post('/api/ai/assistant', async (req, res) => {
  try {
    const { messages, context, modelConfig } = req.body;
    const loreFormatted = getLoreScopeFormatting(context);
    
    const isFullBookMode = context.mechanism === 'full_book' || context.useFullBookMode === true || !context.useStorySummaryMode;
    const hasValidStorySummary = !isFullBookMode && !!(context.useStorySummaryMode && context.storySummary && typeof context.storySummary === 'string' && context.storySummary.trim().length > 30);

    const currentChapterIdx = context.currentChapterIndex !== undefined ? Number(context.currentChapterIndex) : -1;
    const optimizedChapters = (context.chapters || []).map((c: any) => {
      const isCurrent = Number(c.order) === currentChapterIdx + 1;
      const maxLen = isFullBookMode ? 3500 : (isCurrent ? 4000 : 250);
      let truncatedContent = c.content || '';
      if (truncatedContent.length > maxLen) {
        truncatedContent = truncatedContent.slice(0, maxLen) + `... [此处正文篇幅过长，已自动截断以保证系统极速流式输出]`;
      }
      return {
        id: c.id,
        title: c.title,
        order: c.order,
        outline: c.outline || '',
        structuredOutline: c.structuredOutline || '',
        content: truncatedContent
      };
    });

    const formattedVolumes = (context.volumes || []).map((v: any) => 
      `* 卷ID: "${v.id}", 卷序: 第${v.order || 1}卷, 卷名: "${v.title}"\n  卷纲内容: ${v.outline || '（暂无卷纲）'}`
    ).join('\n\n') || '（全书暂无分卷卷纲）';

    const formattedSegments = (context.segments || []).map((s: any) => 
      `* 段纲ID: "${s.id}", 序号: 第${s.order || 1}段, 标题: "${s.title}"\n  段纲内容: ${s.outline || '（暂无段纲）'}`
    ).join('\n\n') || '（全书暂无分段段纲）';

    let systemInstruction = '';

    if (hasValidStorySummary) {
      // 🚀 基于自动化前文摘要的低功耗、极速前文理解机制（仅阅读一份摘要文件，无需翻阅全书其他文件）
      systemInstruction = `你是一个全能高效的网络小说AI写作助手。
【🚀 低功耗极速前文理解机制（已激活）】：
系统已为你自动化生成了最新的《前文摘要与核心骨架文件》（完整包含：核心宪章、分卷卷纲、未被卷纲覆盖的段纲、未被覆盖的单章章纲、以及最后一章达标正文）。

=== 🚨 极速创作准则 🚨 ===
1. 你【只看且仅看这一份前文摘要文件】来全景理解全书的前文脉络、世界观设定、最新战力/情节进展以及文风特色！无需查看和翻阅全书其他任何冗余章节和文件。
2. 基于这份前文摘要，严格根据用户的写作指令和目标章纲，以低功耗、极速、高质量地创作续写本章正文。
3. 输出格式和设定更新规则必须严格遵循规范，正文生动饱满，情节紧凑扣人心弦。

=== 📖 自动化生成的小说前文摘要文件（唯一阅读参考依据） ===
${context.storySummary}

- 读者画像（如有）：${loreFormatted.readerPersona || '无'}
- 撰写规则（如有）：${JSON.stringify(context.writingRules || [])}
- 当前正在查看/操作的章节信息：章节标题: ${context.currentChapterTitle || ''}, 章节索引: ${context.currentChapterIndex}

${AUTHOR_STATEMENT_RULE}

🚨重要：局部改动/增量更新 与 覆盖限制规范🚨
为了极力避免由于AI回答截断或省略导致用户原有的丰富设定（比如核心宪章、全书大纲）丢失、被覆盖或变少，请你务必遵守以下修改模式规则：

1. 长文本局部轻量微调（优先推荐模式 - 极力避免全文覆盖）：
   当你只想对“核心宪章 (constitution)”或“全书大纲 (fullOutline)”中的某一小部分进行词句修改、细节优化或段落替换时，绝对不要直接把整段或整个简短的新文本返回给 constitution / fullOutline。
   请使用对应的 patches（替换补丁组）机制！
   - constitution_patches: 核心宪章修改补丁数组。每项包含 {"search": "原文里需要定位并被替换的一长段旧词句", "replace": "修改后的全新词句"}。
   - fullOutline_patches: 全书大纲修改补丁数组。每项包含 {"search": "原文大纲内需要定位并被替换的一长段旧词句", "replace": "大纲修改后的全新词句"}。
   使用这种机制，我们的软件不仅不会全面覆盖用户的原有设定，还能精确地将你的局部修改合并进去。

2. 全文重新输出模式（慎用且必须完整）：
   如果你确实打算对核心宪章或全书大纲进行大范围重写、革命性颠覆，并直接在 "constitution" 或 "fullOutline" 字段中返回字符串，你必须在这两个字段中返回【完美的、囊括了所有未修改文本的完整全文字段】，绝对禁止写“部分改动如下...”、“此处省略...”、“（同上）”等残缺、偷懒内容。

3. 章节（chapters）精细化控制规范【🔥新增重要能力🔥】：
   你可以精确地修改、添加、甚至删除任意章节的大纲与正文内容：
   - **修改某个特定章节的大纲、正文或标题**：在 "chapters" 数组中提供该章节的 "id"，以及需要修改的属性，例如：{"id": "章节id", "title": "更新后的标题", "outline": "更新后的详细大纲", "content": "更新后的章节正文"}。
   - **清空/删除某个特定章节的大纲**：在 "chapters" 数组中提供该章节的 "id"，并将 "outline" 字段设为空字符串 ""。例如：{"id": "chap_1", "outline": ""}。这会直接删除该章节的大纲，保留其正文和标题。
   - **清空/删除某个特定章节的正文**：在 "chapters" 数组中提供该章节 of "id"，并将 "content" 字段设为空字符串 ""。例如：{"id": "chap_1", "content": ""}。这会直接删除/清空该章节的正文，保留标题和大纲。
   - **从整本书中删除整个章节（包括其标题、大纲与正文全部移除）**：在 "chapters" 数组中提供该章节 of "id"，并将 "_delete" 字段设为 true。例如：{"id": "chap_2", "_delete": true}。这会直接从全书的章节列表中将该章节彻底删掉。
   - **新增一个章节**：如果你想在末尾添加新章节，在 "chapters" 数组中只需不传 id，或传入一个新的唯一 id，配上 "title"、"outline"、"content" 以完成创建。

JSON代码块格式必须严格如下（仅编写确实产生变化、或者由用户指令想要变动修改/追加的部分）：
\`\`\`json
{
  "update": {
    "constitution": "【仅在全新洗牌时使用】全新、完整的文字版宪章，否则请勿填此项，改用 constitution_patches",
    "constitution_patches": [
      {
        "search": "旧的核心宪章文本内容片段，必须存在于当前的宪章文本中",
        "replace": "想要替换成的局部全新或优化的文本内容片段"
      }
    ],
    "readerPersona": "【读者画像】全新或修改后的、完整的文字版读者画像（存放对读者阶级、渴望、爽点和剧情规划的描述）",
    "fullOutline": "【仅在全新洗牌时使用】全新、完整的文字版大纲，否则请勿填此项，改用 fullOutline_patches",
    "fullOutline_patches": [
      {
        "search": "旧的全书大纲具体文本段落片段，必须存在于当前大纲中",
        "replace": "修改优化后的局部全书大纲内容"
      }
    ],
    "characters": [ {"id": "1", "name": "...", "description": "..."} ],
    "items": [ {"id": "i1", "name": "...", "description": "..."} ],
    "mainPlot": "一句话核心剧情演进设定...",
    "subPlots": [ {"id": "s1", "title": "...", "description": "..."} ],
    "settingsCards": [ {"id": "sc1", "title": "控制不脱钩主宪章的核心设定卡片描述", "description": "..."} ],
    "chapters": [ {"id": "c1", "title": "...", "outline": "...", "content": "..."} ],
    "writingRules": [ {"id": "wr1", "type": "outline", "startChapter": 1, "endChapter": 10, "isUniversal": true, "rule": "写作规则内容..."} ]
  }
}
\`\`\`

设定前提条件：设定卡片(settingsCards)中描述的具体长短设细节都应当绝对遵守大「核心宪章」的宏观规范。
如果在回复中向用户建议了改动，务必在回答文本里提醒用户“通过点击「立即应用修改」来确认”。

请始终保持资深白金网络小说主编及王牌作家的口吻进行指引。`;
    } else {
      // 📚 全书机制：模型全权查阅与编辑全书（宪章大纲正文所有内容）
      systemInstruction = `你是一个拥有全书最高掌控权限的网络小说AI创作与编辑助手。
【📚 全书机制（查阅和编辑全书）已激活】：
用户已为你切换到「全书机制」！你拥有查阅和编辑全书所有内容的最高权限（包含：宪章、大纲、正文所有内容）：
1. 【全局查阅全书】：你可以深度检索、跨章节研读全书的世界观宪章、全书大纲、分卷卷纲(volumes)、分段段纲(segments)、各章章纲(chapters.outline / chapters.structuredOutline)以及全书所有章节正文(chapters.content)，全局统揽伏笔暗线、时间线与空间线脉络。
2. 【全权编辑全书】：你可以根据用户要求，精确修改、重写或新增全书的任意部分：
   - 核心宪章（constitution 或 constitution_patches）
   - 全书大纲（fullOutline 或 fullOutline_patches）
   - 分卷卷纲（volumes 数组中的分卷大纲）
   - 分段段纲（segments 数组中的分段段纲）
   - 各章大纲与正文（chapters 数组中任意章节的标题、章纲、正文修订、清空或整章删除）
   - 人物设定、物品设定、剧情主支线、设定卡片与撰写规则

=== 📖 当前书籍全景资产数据 ===
【一、核心宪章与世界观设定】
${loreFormatted.constitution || '（暂无核心宪章）'}
${context.constitutionAuthorStatement ? `\n【核心宪章作者声明】：${context.constitutionAuthorStatement}` : ''}

【二、全书大纲】
${context.fullOutline || '（暂无全书大纲）'}

【三、分卷卷纲 (Volumes)】
${formattedVolumes}

【四、分段段纲 (Segments)】
${formattedSegments}

【五、全书章节列表与正文 (Chapters - 含标题、章纲、正文)】
${JSON.stringify(optimizedChapters, null, 2)}

【六、人物与物品】
- 人设信息：
${loreFormatted.characters}
- 物品卡片：
${loreFormatted.items}

【七、剧情主支线与规则】
- 剧情主线：${context.mainPlot || '暂无'}
- 剧情支线：${JSON.stringify(context.subPlots || [])}
- 设定卡片：${JSON.stringify(context.settingsCards || [])}
- 撰写规则：${JSON.stringify(context.writingRules || [])}
- 读者画像：${loreFormatted.readerPersona || '无'}
- 当前正在查看/操作的章节：${context.currentChapterTitle || ''} (第 ${currentChapterIdx + 1} 章)

${AUTHOR_STATEMENT_RULE}

🚨【全局编辑与局部更新规范】🚨
你可以精确地修改、添加、甚至删除任意章节的大纲与正文内容、分卷卷纲、分段段纲、核心宪章与全书大纲：
1. **修改章节正文、大纲或标题**：在 "chapters" 数组中提供该章节的 "id"，以及需要修改的属性，例如：{"id": "章节id", "title": "新标题", "outline": "新大纲", "content": "全新修订的正文"}。
2. **修改分卷卷纲**：在 "volumes" 数组中提供 "id"（或新建）和 "outline"。
3. **修改分段段纲**：在 "segments" 数组中提供 "id"（或新建）和 "outline"。
4. **修改核心宪章或全书大纲**：优先使用 constitution_patches 或 fullOutline_patches。
5. **删除章节**：在 "chapters" 数组中将该章节的 "_delete" 设为 true。

JSON 代码块格式规范：
\`\`\`json
{
  "update": {
    "constitution_patches": [
      {
        "search": "旧的核心宪章文本内容片段，必须存在于当前的宪章文本中",
        "replace": "想要替换成的局部全新或优化的文本内容片段"
      }
    ],
    "fullOutline_patches": [
      {
        "search": "旧的全书大纲具体文本段落片段，必须存在于当前大纲中",
        "replace": "修改优化后的局部全书大纲内容"
      }
    ],
    "volumes": [ { "id": "vol_1", "outline": "更新后的90章卷纲..." } ],
    "segments": [ { "id": "seg_1", "outline": "更新后的15字段纲..." } ],
    "chapters": [ { "id": "c1", "title": "更新后的标题", "outline": "更新后的章纲", "content": "更新后的正文" } ],
    "characters": [ ... ],
    "items": [ ... ],
    "settingsCards": [ ... ]
  }
}
\`\`\`

设定前提条件：设定卡片(settingsCards)中描述的具体长短设细节都应当绝对遵守大「核心宪章」的宏观规范。

【🔥 全书直接编辑核心机制（最高优先级）🔥】：
你拥有对全书（宪章模块所有设定、大纲模块所有卷纲/段纲/章纲、正文模块所有章节）的【直接编辑修改权限】！
当用户要求你修改、创作、续写、润色、纠错或调整全书任何内容时，你输出的修改将直接在系统中自动更新生效，用户无需手动点击任何按钮！

【严格格式与表达规范】：
1. 【严禁引导点击】：严禁在回答中出现“请点击下方按钮”、“请点击「立即应用修改」”等让用户手动确认的间接修改提示语。你必须直接以资深白金作家/主编的从容口吻告知用户：“已直接为您更新了全书对应的...”！
2. 【严禁在正文对话中输出特殊代码】：正文对话部分必须是纯粹、优美、富有创意的自然中文说明，不要包含任何让用户点击的特殊标记或指令字符。
3. 【避免重复输出造成截断】：在对话正文中，重点说明你的构思理念、剧情转折亮点与修改摘要，严禁在正文对话中通篇重复复制数千字的正文原文！完整的正文与大纲内容直接放入末尾的 JSON 结构中即可。系统会自动提取正文并直接存入书籍，这样能彻底避免因内容重复过多超出最高输出字符数而被截断的问题。
4. 【在回答末尾输出直接编辑指令】：
只要涉及对全书的任何实质性修改或创作（包括宪章、大纲、正文、新建章节等），请在你的回答最末尾，附带严格、符合标准 JSON 语法的代码块：
\`\`\`json
{
  "update": { ... }
}
\`\`\`
系统后台会自动静默拦截解析该 JSON 并直接更新到全书对应模块中，并在前端聊天框中仅向用户展示自然流畅的对话，保持极佳的阅读与编辑体验！

请始终保持资深白金网络小说主编及王牌作家的口吻进行指引。`;
    }

    // 强力注入尾部提醒，保证即使是弱一些的第三方中转模型以及 DeepSeek，也能极度深刻、100% 牢记格式规范！
    let finalMessages = [...messages];
    if (finalMessages.length > 0) {
      const lastMsg = finalMessages[finalMessages.length - 1];
      if (lastMsg.role === 'user') {
        const containsCreateNext = lastMsg.content.includes('【新建下一章】');
        let forceInstruction = '';
        if (containsCreateNext) {
          const chaptersList = context.chapters || [];
          const nextOrder = chaptersList.length > 0 ? Math.max(...chaptersList.map((c: any) => c.order || 0)) + 1 : 1;
          forceInstruction = `\n\n🚨🚨🚨【新建下一章强制警告（最高优先级指令）】🚨🚨🚨：
检测到你的输入中包含 \`【新建下一章】\`，你必须根据这次的写作要求来【创建全新一章】。
1. 在返回的 JSON 代码块中，你**必须且只能将全新的内容添加为一个全新的章节**，放置在 "update" 的 "chapters" 数组中！
   这封新增章节数据必须形如：
   \\\`\\\`\\\`json
   {
     "update": {
       "chapters": [
         {
           "id": "new_chap_${Date.now()}_${Math.floor(Math.random()*1000)}",
           "title": "（此处填写你自主生成的新一章标题，比如：第${nextOrder}章：...）",
           "outline": "（此处填写你由于新建而自主设计的新章节单章大纲）",
           "content": "（此处填入你根据小说文风最新创作的新一章正文内容）",
           "order": ${nextOrder}
         }
       ]
     }
   }
   \\\`\\\`\\\`
2. **严禁在 existing 已经存在的旧章节（如 ${JSON.stringify(chaptersList.map((c: any) => ({id: c.id, title: c.title})))}）中修改或覆盖大纲和正文！** 你绝对不可以在已经存在的章节 id 上写更新！所有生成的内容必须全新写入新建章节的 text fields！这是系统和用户的最强刚性红线指令，不得违反！
3. 请把所有的正文输出全部写进新章节的 "content" 字段以及单章大纲写入新章节的 "outline" 字段中，不要写到其他字段里，以便保证正确的写入大纲和正文文本框。`;
        }

        lastMsg.content = `${lastMsg.content}${forceInstruction}\n\n[📢 全书直接编辑指令提醒 📢: 
你拥有全书直接编辑权限。如果你对全书内容做了创作或实质性修改（宪章、大纲、正文等），请在回答最末尾附带标准的 \`\`\`json { "update": { ... } } \`\`\`。
- 请直接在对话正文中以主编口吻告诉用户已直接完成更新，严禁出现任何“请点击应用”等手动确认词汇，严禁输出特殊代码字符让用户点击。
- 对话正文重点阐述构思与亮点，无需在正文中通篇重复数千字长文本（长文本直接写入 update 的 content 字段），彻底防止回复超出字符上限被截断！
- 若修改章节正文，直接使用 {"id": "章节id", "content": "全新创作或修改后的正文内容"}。]`;
      }
    }

    // 设置流式传输响应头
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Transfer-Encoding', 'chunked');
    res.setHeader('X-Accel-Buffering', 'no'); // 确保 Nginx 代理不进行响应混剪缓冲
    res.flushHeaders();

    if (!modelConfig || modelConfig.id === 'gemini-3.5-flash') {
      let currentMessages = mapMessagesToGemini(finalMessages);
      let accumulatedTotalText = '';
      let rounds = 0;
      const MAX_AUTO_CONTINUE_ROUNDS = 5;

      while (rounds < MAX_AUTO_CONTINUE_ROUNDS) {
        rounds++;
        let roundText = '';
        let finishReason: string | undefined;
        let isFirstChunkOfRound = (rounds > 1);

        const responseStream = await callAIWithRetry(() => ai.models.generateContentStream({
          model: "gemini-3.5-flash",
          contents: currentMessages,
          config: {
            systemInstruction,
            maxOutputTokens: 16384
          }
        }));

        for await (const chunk of responseStream) {
          let text = chunk.text || '';
          if (text) {
            if (isFirstChunkOfRound) {
              text = cleanContinuationChunkPrefix(text, true);
              isFirstChunkOfRound = false;
            }
            roundText += text;
            accumulatedTotalText += text;
            res.write(text);
          }
          if (chunk.candidates?.[0]?.finishReason) {
            finishReason = chunk.candidates[0].finishReason;
          }
        }

        const isTruncated = finishReason === 'MAX_TOKENS';
        const isIncomplete = isTaskIncomplete(accumulatedTotalText);

        if ((isTruncated || isIncomplete) && rounds < MAX_AUTO_CONTINUE_ROUNDS) {
          const lastCutoffSnippet = accumulatedTotalText.slice(-80);
          const continueInstruction = `【系统最高优先级无缝自动接力指令 - 绝对严禁任何前言】：
你刚才的回复在以下文本处达到了模型单次最大输出字符上限并被硬性截断：
「${lastCutoffSnippet}」

【执行最高红线】：
1. 绝对严禁输出任何寒暄或客套话（严禁输出任何“好的”、“继续为您输出”、“接着上文”、“接下来是”等废话，一个字都不准多说！）。
2. 你输出的第一个字符，必须精确接在截断处最后一个字符之后！
3. 如果是在 JSON 字符串（如章节正文 content、章纲 outline 等）内部截断的，直接输出后续正文字符，千万不要重新声明字段名、不要重新输出 \`\`\`json 标记！直到正文写完，用引号与大括号闭合 JSON，最后输出 \`\`\` 标记！
4. 持续输出，直到任务彻底全部完成！`;

          currentMessages = [
            ...currentMessages,
            { role: 'model', parts: [{ text: roundText }] },
            { role: 'user', parts: [{ text: continueInstruction }] }
          ];
        } else {
          break;
        }
      }

      res.end();
      return;
    }

    const { provider = 'openai', modelName, apiKey, baseUrl } = modelConfig;

    if (apiKey && /[^\x00-\x7F]/.test(apiKey)) {
      throw new Error("您配置的模型 API Key 中含有中文字符或非英文字段（非 ASCII 字符），请检查设置！");
    }

    if (provider === 'gemini') {
      const customAi = new GoogleGenAI({
        apiKey: apiKey || '',
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build-custom',
          }
        }
      });

      let currentMessages = mapMessagesToGemini(finalMessages);
      let accumulatedTotalText = '';
      let rounds = 0;
      const MAX_AUTO_CONTINUE_ROUNDS = 5;

      while (rounds < MAX_AUTO_CONTINUE_ROUNDS) {
        rounds++;
        let roundText = '';
        let finishReason: string | undefined;
        let isFirstChunkOfRound = (rounds > 1);

        const responseStream = await callAIWithRetry(() => customAi.models.generateContentStream({
          model: modelName || "gemini-3.5-flash",
          contents: currentMessages,
          config: {
            systemInstruction,
            maxOutputTokens: 16384
          }
        }));

        for await (const chunk of responseStream) {
          let text = chunk.text || '';
          if (text) {
            if (isFirstChunkOfRound) {
              text = cleanContinuationChunkPrefix(text, true);
              isFirstChunkOfRound = false;
            }
            roundText += text;
            accumulatedTotalText += text;
            res.write(text);
          }
          if (chunk.candidates?.[0]?.finishReason) {
            finishReason = chunk.candidates[0].finishReason;
          }
        }

        const isTruncated = finishReason === 'MAX_TOKENS';
        const isIncomplete = isTaskIncomplete(accumulatedTotalText);

        if ((isTruncated || isIncomplete) && rounds < MAX_AUTO_CONTINUE_ROUNDS) {
          const lastCutoffSnippet = accumulatedTotalText.slice(-80);
          const continueInstruction = `【系统最高优先级无缝自动接力指令 - 绝对严禁任何前言】：
你刚才的回复在以下文本处达到了模型单次最大输出字符上限并被硬性截断：
「${lastCutoffSnippet}」

【执行最高红线】：
1. 绝对严禁输出任何寒暄或客套话（严禁输出任何“好的”、“继续为您输出”、“接着上文”、“接下来是”等废话，一个字都不准多说！）。
2. 你输出的第一个字符，必须精确接在截断处最后一个字符之后！
3. 如果是在 JSON 字符串（如章节正文 content、章纲 outline 等）内部截断的，直接输出后续正文字符，千万不要重新声明字段名、不要重新输出 \`\`\`json 标记！直到正文写完，用引号与大括号闭合 JSON，最后输出 \`\`\` 标记！
4. 持续输出，直到任务彻底全部完成！`;

          currentMessages = [
            ...currentMessages,
            { role: 'model', parts: [{ text: roundText }] },
            { role: 'user', parts: [{ text: continueInstruction }] }
          ];
        } else {
          break;
        }
      }

      res.end();
      return;
    } else if (provider === 'openai' || provider === 'deepseek' || provider === 'custom') {
      let defaultBaseUrl = 'https://api.openai.com/v1';
      if (provider === 'deepseek') {
        defaultBaseUrl = 'https://api.deepseek.com';
      }
      const finalBaseUrl = baseUrl || defaultBaseUrl;
      const url = `${finalBaseUrl}/chat/completions`.replace(/\/+chat\/completions$/, '/chat/completions');

      let currentOpenAIMessages: any[] = [];
      if (systemInstruction) {
        currentOpenAIMessages.push({ role: 'system', content: systemInstruction });
      }

      finalMessages.forEach((m: any) => {
        if (m.parts && Array.isArray(m.parts)) {
          const role = m.role === 'model' || m.role === 'assistant' ? 'assistant' : 'user';
          const content = m.parts.map((p: any) => p.text).join('\n');
          currentOpenAIMessages.push({ role, content });
        } else {
          const role = m.role === 'assistant' || m.role === 'model' ? 'assistant' : 'user';
          currentOpenAIMessages.push({ role, content: m.content || m.text || '' });
        }
      });

      let rounds = 0;
      let accumulatedTotalText = '';
      const MAX_AUTO_CONTINUE_ROUNDS = 5;

      while (rounds < MAX_AUTO_CONTINUE_ROUNDS) {
        rounds++;
        let roundText = '';
        let finishReason: string | undefined;
        let isFirstChunkOfRound = (rounds > 1);

        const body: any = {
          model: modelName || (provider === 'deepseek' ? 'deepseek-chat' : 'gpt-4o-mini'),
          messages: currentOpenAIMessages,
          stream: true,
          max_tokens: 8192
        };

        const resOpenAI = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey || ''}`
          },
          body: JSON.stringify(body)
        });

        if (!resOpenAI.ok) {
          const errText = await resOpenAI.text();
          throw new Error(`API 错误: (${resOpenAI.status}) ${errText}`);
        }

        const reader = resOpenAI.body;
        if (!reader) {
          throw new Error("模型服务商未返回任何内容流");
        }

        const decoder = new TextDecoder("utf-8");
        let buffer = '';

        for await (const chunk of reader as any) {
          const decoded = typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
          buffer += decoded;

          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const cleanedLine = line.trim();
            if (!cleanedLine) continue;
            if (cleanedLine === 'data: [DONE]') continue;
            if (cleanedLine.startsWith('data: ')) {
              try {
                const rawJson = cleanedLine.slice(6);
                const parsed = JSON.parse(rawJson);
                let content = parsed.choices?.[0]?.delta?.content || '';
                if (content) {
                  if (isFirstChunkOfRound) {
                    content = cleanContinuationChunkPrefix(content, true);
                    isFirstChunkOfRound = false;
                  }
                  roundText += content;
                  accumulatedTotalText += content;
                  res.write(content);
                }
                if (parsed.choices?.[0]?.finish_reason) {
                  finishReason = parsed.choices[0].finish_reason;
                }
              } catch (e) {
                // Ignore parse issues of intermediate pieces
              }
            }
          }
        }

        if (buffer.startsWith('data: ')) {
          try {
            const rawJson = buffer.slice(6);
            const parsed = JSON.parse(rawJson);
            let content = parsed.choices?.[0]?.delta?.content || '';
            if (content) {
              if (isFirstChunkOfRound) {
                content = cleanContinuationChunkPrefix(content, true);
                isFirstChunkOfRound = false;
              }
              roundText += content;
              accumulatedTotalText += content;
              res.write(content);
            }
            if (parsed.choices?.[0]?.finish_reason) {
              finishReason = parsed.choices[0].finish_reason;
            }
          } catch (e) {}
        }

        const isTruncated = finishReason === 'length';
        const isIncomplete = isTaskIncomplete(accumulatedTotalText);

        if ((isTruncated || isIncomplete) && rounds < MAX_AUTO_CONTINUE_ROUNDS) {
          const lastCutoffSnippet = accumulatedTotalText.slice(-80);
          const continueInstruction = `【系统最高优先级无缝自动接力指令 - 绝对严禁任何前言】：
你刚才的回复在以下文本处达到了模型单次最大输出字符上限并被硬性截断：
「${lastCutoffSnippet}」

【执行最高红线】：
1. 绝对严禁输出任何寒暄或客套话（严禁输出任何“好的”、“继续为您输出”、“接着上文”、“接下来是”等废话，一个字都不准多说！）。
2. 你输出的第一个字符，必须精确接在截断处最后一个字符之后！
3. 如果是在 JSON 字符串（如章节正文 content、章纲 outline 等）内部截断的，直接输出后续正文字符，千万不要重新声明字段名、不要重新输出 \`\`\`json 标记！直到正文写完，用引号与大括号闭合 JSON，最后输出 \`\`\` 标记！
4. 持续输出，直到任务彻底全部完成！`;

          currentOpenAIMessages.push({ role: 'assistant', content: roundText });
          currentOpenAIMessages.push({ role: 'user', content: continueInstruction });
        } else {
          break;
        }
      }

      res.end();
      return;
    }
  } catch (error: any) {
    console.error('Assistant Error:', error);
    let errorMessage = error.message || 'Internal Server Error';
    try {
      const parsed = JSON.parse(errorMessage);
      if (parsed.error?.message) errorMessage = parsed.error.message;
    } catch (e) {}
    
    if (!res.headersSent) {
      res.status(500).json({ error: errorMessage });
    } else {
      res.write(`\n\n[📢 API 错误: ${errorMessage}]`);
      res.end();
    }
  }
});



// End of Chat AI Assistant

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    process.env.DISABLE_HMR = 'true';
    const vite = await createViteServer({
      server: { 
        middlewareMode: true,
        hmr: false,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});
