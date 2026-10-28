import { useState, useEffect, useRef, Fragment } from 'react';
import { BrowserRouter as Router, Routes, Route, useNavigate, useParams } from 'react-router-dom';
import { 
  Book as BookIcon, 
  Settings, 
  FileText, 
  Layout, 
  Plus, 
  Trash2, 
  Sparkles, 
  Download, 
  Upload, 
  ChevronLeft,
  X,
  Send,
  Loader2,
  Menu,
  Users,
  Briefcase,
  Zap,
  Sun,
  Crown,
  Shield,
  ShieldCheck,
  Activity,
  Scissors,
  Globe,
  Undo,
  Redo,
  Cpu,
  Copy,
  History,
  Maximize2,
  Minimize2,
  Pin,
  PlusCircle,
  RefreshCw,
  Anchor,
  Check,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  LogOut,
  Eye,
  Info,
  Folder,
  FolderOpen,
  ChevronDown,
  ChevronRight,
  Lock,
  Unlock,
  Edit3,
  BookOpen,
  ArrowDownToLine,
  ArrowUpToLine,
  Compass,
  ArrowUp,
  ArrowDown,
  GitMerge,
  ArrowRightLeft,
  ArrowLeft,
  Target,
  Pause,
  Play,
  RotateCcw,
  Clock,
  SlidersHorizontal,
  Save,
  Archive,
  FolderTree,
  FileArchive
} from 'lucide-react';
import JSZip from 'jszip';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { GenerateTitlesModal } from './components/GenerateTitlesModal';
import { 
  getStoredBooksSync, 
  loadStoredBooksAsync, 
  saveStoredBooksSync, 
  updateBookInStorage,
  safeLocalStorageSet,
  safeLocalStorageGet
} from './utils/dbStorage';
import { screenWakeLockManager } from './utils/wakeLockManager';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Types ---
interface ChapterMetrics {
  visual: number;      // 画面感
  empathy: number;     // 代入感
  immersion: number;   // 沉浸感
  satisfaction: number;// 爽感
  flow: number;        // 流畅感
  interest: number;    // 趣味性
  logic: number;       // 逻辑性
  aiRate: number;      // AI率 (0 - 100)
}

interface Volume {
  id: string;
  title: string;
  outline: string;
  order: number;
}

interface VolumeSegment {
  id: string;
  title: string;
  outline: string;
  order: number;
  volumeId?: string;
}

export interface MacroOutline {
  id: string;
  title: string;
  outline: string;
  order: number;
  volumeIds?: string[];
}

export interface GrandOutline {
  id: string;
  title: string;
  outline: string;
  order: number;
  macroOutlineIds?: string[];
}

interface SubVolumeOutline {
  id: string;
  title: string;
  outline: string;
  parentVolumeIds: string[];
  order: number;
}

interface SubSegmentOutline {
  id: string;
  title: string;
  outline: string;
  parentSegmentIds: string[];
  order: number;
}

interface Chapter {
  id: string;
  title: string;
  outline: string;
  plainOutline?: string; // 大白话版本章纲（供正文写作优先提取）
  structuredOutline?: string; // 结构化版本章纲（供生成段纲、前文回忆提取）
  previousSummary?: string; // 前文概括（基于本章前文摘要文档生成的三百字前文概要）
  content: string;
  order: number;
  metrics?: ChapterMetrics;
  isStructuredOutline?: boolean; // 是否为结构化章纲（通过正文转章纲提炼得到的标准化章纲）
}

export function getChapterPlainOutline(chapter?: Chapter | null): string {
  if (!chapter) return '';
  if (chapter.plainOutline !== undefined && chapter.plainOutline !== null) return chapter.plainOutline;
  if (!chapter.isStructuredOutline && chapter.outline) return chapter.outline;
  return '';
}

export function getChapterStructuredOutline(chapter?: Chapter | null): string {
  if (!chapter) return '';
  if (chapter.structuredOutline !== undefined && chapter.structuredOutline !== null) return chapter.structuredOutline;
  if (chapter.isStructuredOutline && chapter.outline) return chapter.outline;
  return '';
}

interface Character {
  id: string;
  name: string;
  description: string;
  authorStatement?: string;
}

interface BookItem {
  id: string;
  name: string;
  description: string;
  authorStatement?: string;
}

interface SubPlot {
  id: string;
  title: string;
  description: string;
}

interface SettingCard {
  id: string;
  title: string;
  description: string;
}

interface WritingRule {
  id: string;
  type: 'outline' | 'body'; // 'outline' for 大纲, 'body' for 正文
  startChapter: number;      // 起始章节号
  endChapter: number;        // 结束章节号（含）
  rule: string;              // 规则提示词内容
  isUniversal?: boolean;     // 是否为通用写作规则 (全局/不受限于具体章节号)
  locked?: boolean;          // 是否锁定 (防止AI助手修改或删除)
  iteratedChapterCount?: number; // 已迭代章节数（记录已解构至第几章，支持用户手动编辑和AI自动同步更新）
}

export type FutureItemType = '后续剧情' | '设定变化' | '人物弧光' | '剧情走向' | '场景画面';

export interface FutureOutlineItem {
  id: string;
  order: number;                    // 标注数字/序号
  type: FutureItemType;             // 标注类型
  targetChapterScope: string;       // 预计章节范围 (例如："第30章±5章" 或 "30~35章")
  summary: string;                  // 后续内容概括
  scene: string;                    // 后续场景 (由用户撰写，模型不可更改)
  connectionNote: string;           // 连接说明 (可由用户和模型撰写/修改，指如何基于前文和目前的剧情进度，在用户指定的章节数中，衔接到用户撰写的后续场景)
}

interface Book {
  id: string;
  title: string;
  description: string;
  constitution: string; // 宪章 (原 宪章设定)
  constitutionAuthorStatement?: string; // 宪章作者声明
  constitution_patches?: { search: string; replace: string; }[]; // 宪章修改补丁
  fullOutline: string; // 宪章大纲 (全书大纲)
  fullOutline_patches?: { search: string; replace: string; }[]; // 大纲修改补丁
  fullOutlineAuthorStatement?: string; // 全书大纲作者声明
  characters: Character[];
  items?: BookItem[]; // 物品
  mainPlot?: string; // 主线 (单个文本)
  subPlots?: SubPlot[]; // 支线列表
  settingsCards?: SettingCard[]; // 设定卡片列表
  writingRules?: WritingRule[];  // 撰写规则列表
  styleAnchor?: string;          // 风格描点 (固定文风)
  readerPersona?: string;        // 读者画像
  coreIntention?: string;        // 本书立意 (宏观方向与期待)
  lastSyncedChapter?: number;    // 已同步章节的进度标记
  basePrompt: string;
  continuePrompt?: string;       // 续写下一章的通用提示词
  previousStorySummary?: string; // 近期/前文关键剧情摘要
  chapters: Chapter[];
  grandOutlines?: GrandOutline[]; // 总纲维度 (每3个大纲提炼为一个总纲，每总纲覆盖1620章)
  macroOutlines?: MacroOutline[]; // 大纲维度 (每6卷卷纲提炼为一个大纲，每大纲覆盖540章)
  volumes?: Volume[];
  subVolumeOutlines?: SubVolumeOutline[];
  volumeSegments?: VolumeSegment[];
  segments?: VolumeSegment[];
  subSegmentOutlines?: SubSegmentOutline[];
  futureOutlines?: FutureOutlineItem[]; // 后续维度 (无限个后续规划文本框)
  draftOutline?: string; // 大纲草稿 (保留兼容)
  chapterOutlineReferenceFormat?: string; // 章节大纲参考格式
  plainOutlineStandard?: string; // 本书大白话章纲标准
  structuredOutlineStandard?: string; // 本书结构化章纲标准
  convertOutlineMode?: 'independent' | 'complete'; // 正文转章纲模式：'independent'(独立转换) | 'complete'(完整转换)
}

// --- Default Fallbacks ---
export const DEFAULT_PLAIN_OUTLINE_STANDARD = `【大白话章纲标准要求】：
1. 模型绝对只依据所给的章节正文内容，提炼本章中实际发生的情节与人物行动，严禁重新构思脑补未经发生的剧情，严禁脱离现有正文。
2. 以通俗流畅、生动具体的大白话行文风格叙述本章剧情脉络，字数严格控制在 500 字左右（450~600字）。
3. 清晰呈现大白话情节脉络：
   - 【起因与开局】：男主（主角）开局在做什么事、处于何种境地或遇到了什么人/事件。
   - 【心理动机】：男主内心在想什么、真实目的是什么、有何考量与打算。
   - 【行动与发展】：之后男主具体采取了什么行动或手段，事情如何一步步推进，发生了什么意料之中或意料之外的冲突/交锋。
   - 【结果与悬念】：事件推进到了什么阶段，男主达成了什么结果，给后续剧情留下了什么钩子或发展方向。
4. 风格生动接地气、通俗易懂、条理清晰，直接输出章纲正文内容，严禁输出任何废话寒暄或前言说明。`;

export const DEFAULT_STRUCTURED_OUTLINE_STANDARD = `【结构化章纲标准要求】：
1. 模型绝对只依据所给的章节正文内容提炼，不引入任何外部推测或无关信息。
2. 提炼出的单章章纲必须严格包含以下五个标准化模块：
   - 【核心剧情】：概括本章核心剧情走向、冲突起伏与关键事件节点。
   - 【设定变化】：提炼本章中展现或新增的世界观、规则体系、功法宝物或势力设定。
   - 【主角属性变化】：提炼主角在此章中的修为境界突破、属性/能力/底牌变化、心境或所获状态。
   - 【时间线】：提炼本章正文体现出的时间跨度、昼夜节点或发生时刻。
   - 【空间线】：提炼本章场景发生的地形地点、空间转移路线与移动轨迹。
3. 整篇章纲必须言简意赅、高度结构化提炼，总字数严格控制在 500 字左右（不超过 500 字）。
4. 严格按照以上标准模块直接输出，不要输出任何前言、后记、Markdown 标题或无关解释。`;

const DEFAULT_WRITE_PRESET_PROMPT = `生成第x章（本章），延续风格锚点的文风，并延续上一章末尾的情绪和节奏，每章2000字左右，每一章结尾最好要有钩子吸引玩家追读，每章开头必须衔接上一章末尾段落\n本章剧情∶`;

const DEFAULT_METRICS: ChapterMetrics = {
  visual: 75,
  empathy: 78,
  immersion: 72,
  satisfaction: 80,
  flow: 82,
  interest: 75,
  logic: 80,
  aiRate: 15
};

// --- Mock Service ---
const MOCK_BOOKS: Book[] = [
  {
    id: '1',
    title: '我的修仙之路',
    description: '一个少年不小心掉下悬崖获得神功的故事。',
    constitution: '世界观：九大仙域，实力为尊。修炼核心是提炼星辰之精铸就无上造化根基。',
    fullOutline: '前期：坠崖奇遇，修成乾坤造化诀第一重；中期：宗门崛起，力压天骄；后期：打破九域桎梏，成就万劫至尊之位。',
    fullOutlineAuthorStatement: '',
    characters: [
      { id: '1', name: '林凡', description: '男主，坚毅冷静，拥有乾坤戒，身负林家血海深仇，行事杀伐果断、毫不拖泥带水。' },
      { id: '2', name: '徐清雪', description: '徐家大小姐，天之娇女。曾迫于宗门压力上门退婚，冰清玉洁而有主见，后拜入神宫修行。' }
    ],
    items: [
      { id: 'i1', name: '乾坤戒', description: '林凡母亲留给他的唯一遗物，内藏乾坤造化诀，且能随修为提升扩充内部天地，是一件传说级别的逆天至宝。' }
    ],
    mainPlot: '落魄少年林凡坠崖后于谷底觉醒，解开祖传乾坤戒的逆天造化印记，自此以乾坤诀铸神根、夺造化、碎九极雷劫，开启九仙域无敌争雄之路。',
    subPlots: [
      { id: 's1', title: '三年退婚之约', description: '林凡与徐清雪定下三年战约，要在三年后的流云大比中分出高下，以雪退婚之耻，此线在第五章正式揭开。' }
    ],
    settingsCards: [
      { id: 'sc1', title: '九仙域修行境界', description: '本世界修行法门划分为：炼气期、筑基镜、结丹极、元婴真君、化神秘境。每一层大境界细分为九层天，越级战斗对体质和功法负荷极大。' }
    ],
    writingRules: [
      { id: 'wr1', type: 'outline', startChapter: 1, endChapter: 3, rule: '在第1-3章大纲中，不可出现除林凡外的其他配角获得传承或奇遇。' },
      { id: 'wr2', type: 'body', startChapter: 1, endChapter: 10, rule: '在第1-10章正文中，主角林凡绝对无法增幅出任何神器，也不可提及获得任何天阶法宝，最高只能为黄阶高级，确保前期战力体系稳定。' }
    ],
    styleAnchor: '林凡浑身浴血，胸口那个深凹的墨黑掌印还在不断撕裂体内的经脉，痛入骨髓。\n“林傲！你这个养不熟的狼崽子！”林凡咬破血唇，听着耳旁疾速破空而来的剑芒啸音，双眸中塞满了冲天怒煞。\n就在他即将触地、粉身碎骨的最后一刹，指间那枚古拙黑铁戒指——母亲唯一的遗物乾坤戒，蓦然爆发出一道浩荡如星河的幽白仙芒，瞬间将他的躯体完美包裹。\n在这荒无人烟、万丈深渊的崖底，死寂被一缕不屈的白练破开，属于林凡的逆天传奇就此翻开了沉重而惊艳的第一章！',
    readerPersona: '1. 读者阶级（目前过的什么生活）：\n处于生活工作压力较大的社会中下层（如普通白领、学生、打工人），每天面对繁琐的工作和生活琐事，常感到憋屈与无奈。\n\n2. 渴望和需求：\n极度渴望释放压力，获得逆袭、掌控命运、人前显圣、念头通达的快感与尊严。\n\n3. 为什么看这本书：\n寻找一种现实中无法获得的“爽快感”与“情绪释放”，体验主角从备受欺凌到一路横推、神挡杀神的爽文节奏，缓解现实焦虑。\n\n4. 本书中应包含哪些内容让读者感到爽：\n- 极致的反差：起初被小看，而后以压倒性的实力惊艳全场、疯狂打脸。\n- 丰厚的奇遇/金手指：乾坤戒提供绝对的资源保障与不讲道理的实力暴涨。\n- 绝不憋屈：反派作死立即被拍死，不隔夜。\n- 红颜知己的惊叹与追随。\n\n5. 本书应该如何营造爽点：\n- 抑扬顿挫：先“抑”（拉满反派嘴脸与读者期待）后“扬”（一记重拳彻底击碎敌人的骄傲，让旁观者惊愕、颤抖、倒倒吸冷气）。\n- 情节节奏极快，打脸绝不拖泥带水，爽点即时兑现。\n\n6. 本书应该如何规划剧情发展：\n- 第1-3章：林凡坠崖获乾坤戒逆天功法，重铸至高根基，彻底摆脱废物污名。\n- 第4-10章：返回家族/宗门，通过大比、考核，将曾退婚、暗算自己的对手一个个狠狠踩在脚下，引爆全场。',
    coreIntention: '一个小人物凭借过人胆魄与乾坤至宝，不畏强权压迫，以杀止杀、步步为营，最终横扫九大仙域，登临诸天万劫之巅。全书无论经历多少宗门纷争、秘境夺宝与人情冷暖，男主的一切决断与行动都始终贯彻“逆天改命、唯我独尊”的根本意志。',
    basePrompt: DEFAULT_WRITE_PRESET_PROMPT,
    continuePrompt: '你是一个网络小说续写大师。请根据小说现有的核心设定（宪章、大纲、主角、物品及前面章节正文内容），在不吃设定、保证人设和战力不崩坏的前提下，构思最新章节的详细单章大纲及后续高分正文，实现流畅、无缝 of 剧情续写过渡。',
    previousStorySummary: '林凡被同门兼堂兄林傲在十万大山万丈黑风崖边暗算，身中玄阴毒掌，坠落崖底。在濒死的一瞬，母亲留下的神秘遗物乾坤戒突然被其鲜血唤醒，爆发保护他的乳白色星河仙芒，化解了下坠力。林凡在崖底奇迹生还，并由此触碰到了乾坤戒指内部蕴含的逆天造化传承种子。',
    chapters: [
      { id: 'c1', title: '第一章：坠崖救赎', outline: '林凡被叛徒暗算，坠落十万大山万丈黑风崖，命悬一线。', content: '林凡浑身浴血，胸口那个深凹的墨黑掌印还在不断撕裂体内的经脉，痛入骨髓。\n“林傲！你这个养不熟的狼崽子！”林凡咬破血唇，听着耳旁疾速流感仙芒，看着两旁急速倒退的悬崖寒石，双眸中塞满了冲天怒煞。\n就在他坠地粉身骨碎的最后一刹，指间那枚沾满鲜血的古拙黑铁戒指——母亲的唯一遗物干坤戒，募然爆发出一道浩荡如星河 of 幽白仙芒，瞬间卷起狂风，将他的躯体完美笼罩。\n万丈深渊 of 谷底，一道白练破开了翻滚不息 of 黑雾，也翻开了全新 of 一页。', order: 1, metrics: { visual: 85, empathy: 82, immersion: 80, satisfaction: 75, flow: 84, interest: 70, logic: 85, aiRate: 8 } },
      { id: 'c2', title: '第二章：乾坤造化', outline: '林凡在崖底苏醒，开启乾坤戒，并发现其中的传承功法。', content: '', order: 2, metrics: { visual: 70, empathy: 75, immersion: 70, satisfaction: 60, flow: 78, interest: 72, logic: 80, aiRate: 12 } },
    ],
    volumes: [
      { id: 'v1', title: '第1～90章：初入仙途', outline: '描述林凡坠崖生还，重铸乾坤至高神根，重返宗门流云大比一雪退婚之耻，初露绝世峥嵘的过程。', order: 1 },
      { id: 'v2', title: '第91～180章：风起云涌', outline: '描述林凡进入乾坤秘境，在更广阔的九仙域中夺取无上星辰造化，打破天骄桎梏，力压各大圣地。', order: 2 }
    ],
    volumeSegments: [
      { id: 'vs1', title: '第1～15章：逆天奇遇', outline: '林凡被林傲推落悬崖，觉醒乾坤戒指，并发现乾坤戒内部蕴含的造化传承。', order: 1 },
      { id: 'vs2', title: '第16～30章：重返宗门', outline: '林凡修炼有成重归流云宗，引起轰动，在流云大比首轮战胜对手。', order: 2 },
      { id: 'vs3', title: '第31～45章：大比争锋', outline: '林凡于大比决战中彻底击败徐清雪、林傲，夺得流云第一，开启名动仙途之路。', order: 3 }
    ],
    futureOutlines: [
      {
        id: 'fut_1',
        order: 1,
        type: '后续剧情',
        targetChapterScope: '第30章±5章',
        summary: '林凡突破结丹期，在流云秘境深处与徐清雪重逢解开当年退婚误会',
        scene: '林凡在流云秘境核心剑池中，引动九天星辰之精铸就无暇金丹，雷劫降临天地变色。徐清雪被神宫内门强敌暗算逼入死地，林凡以万剑归宗之势横空出世，一掌击溃强敌。战后两人在星月湖畔长谈，徐清雪道出当年退婚实为保全林家免遭神宫抹杀之苦衷，二人冰释前嫌定下同闯上界之约。',
        connectionNote: '第20-24章：林凡在流云宗暗中积蓄实力，寻找结丹药材，偶遇神宫使者嚣张跋扈埋下徐清雪身不由己的线索；\n第25-28章：流云秘境开启，各方天骄入内争夺机缘，林凡在险境中连破数关，修为达到筑基大圆满；\n第29-33章：秘境深处危机爆发，林凡水到渠成引动金丹雷劫，徐清雪遇险，林凡强势登场救援，顺理成章达成高潮重逢。'
      },
      {
        id: 'fut_2',
        order: 2,
        type: '人物弧光',
        targetChapterScope: '第45章左右',
        summary: '林凡从独善其身的复仇少年，蜕变为肩负宗门与同伴安危的领袖',
        scene: '面对外域圣地的毁灭性压迫，流云宗危在旦夕。林凡没有独自携带乾坤戒逃生，而是主动站在宗门护山大阵前，以自身为阵眼引动乾坤天罡之力，号召全宗弟子同仇敌忾，完成心境上的重大蜕变。',
        connectionNote: '第35-40章：林凡在宗门内逐渐获得师长与年轻弟子的真心拥戴，建立深厚羁绊；\n第41-44章：外域圣地步步紧逼，林凡内心的自私复仇与守护执念产生激烈碰撞，最终在同门舍身掩护的触动下完成觉醒。'
      }
    ],
    draftOutline: '【大纲草稿区】\n可以在这里记录您的临时大纲想法、剧情线灵感、分卷粗略规划、各章节零散段落的大纲草稿等。'
  }
];

// --- Helper to programmatically generate Story Summary text ---
export function generateStorySummaryText(book: Book | null, targetChapterIndex?: number): string {
  if (!book) return '';

  const sortedChapters = [...(book.chapters || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const isTargeted = typeof targetChapterIndex === 'number' && targetChapterIndex >= 0;
  const targetChapters = isTargeted
    ? sortedChapters.slice(0, targetChapterIndex)
    : sortedChapters;
  const targetOrders = targetChapters.map((ch, idx) => ch.order || (idx + 1));
  const targetSet = new Set(targetOrders);

  let fullText = `============================================================\n`;
  fullText += `《${book.title || '未命名作品'}》 - 前文摘要与核心骨架文件\n`;
  fullText += `生成时间：${new Date().toLocaleString()}\n`;
  fullText += `提取规则：宪章（核心宪章+前文提要+设定卡片+人设信息+物品列表+剧情主支+撰写规则+风格锚点+读者画像+本书立意） + 总纲 + 未被总纲覆盖的大纲 + 未被总纲与大纲覆盖的卷纲 + 未被更高维度覆盖的段纲 + 未被更高维度覆盖的章纲 + 最后一章达标正文（字数≥1000字）（优先级：总纲＞大纲＞卷纲＞段纲＞章纲，后续不参与产出）\n`;
  if (isTargeted) {
    fullText += `目标章节范围：前文第 1 章 至 第 ${targetOrders.length > 0 ? Math.max(...targetOrders) : 0} 章\n`;
  }
  fullText += `============================================================\n\n`;

  // 1. 宪章（包含宪章模块的所有内容）
  fullText += `┌──────────────────────────────────────────┐\n`;
  fullText += `│                一、 宪 章 设 定           │\n`;
  fullText += `└──────────────────────────────────────────┘\n\n`;

  // 1.1 核心宪章
  fullText += `【1. 核心宪章】\n`;
  fullText += `${book.constitution ? book.constitution.trim() : '（暂无核心宪章）'}\n`;
  if (book.constitutionAuthorStatement) {
    fullText += `\n【核心宪章作者声明】\n${book.constitutionAuthorStatement.trim()}\n`;
  }
  fullText += `\n`;

  // 1.2 前文提要
  fullText += `【2. 前文提要】\n`;
  fullText += `${book.fullOutline ? book.fullOutline.trim() : '（暂无前文提要）'}\n`;
  if (book.fullOutlineAuthorStatement) {
    fullText += `\n【前文提要作者声明】\n${book.fullOutlineAuthorStatement.trim()}\n`;
  }
  fullText += `\n`;

  // 1.3 设定卡片
  fullText += `【3. 设定卡片】\n`;
  if (book.settingsCards && book.settingsCards.length > 0) {
    book.settingsCards.forEach((card, idx) => {
      fullText += `[设定${idx + 1}：${card.title}]\n${(card.description || '').trim() || '（无详细描述）'}\n\n`;
    });
  } else {
    fullText += `（暂无设定卡片）\n\n`;
  }

  // 1.4 人设信息
  fullText += `【4. 人设信息】\n`;
  if (book.characters && book.characters.length > 0) {
    book.characters.forEach((char, idx) => {
      fullText += `[角色${idx + 1}：${char.name}]\n`;
      fullText += `${(char.description || '').trim() || '（无描述）'}\n`;
      if (char.authorStatement) {
        fullText += `【作者声明】${char.authorStatement.trim()}\n`;
      }
      fullText += `\n`;
    });
  } else {
    fullText += `（暂无人设信息）\n\n`;
  }

  // 1.5 物品列表
  fullText += `【5. 物品列表】\n`;
  if (book.items && book.items.length > 0) {
    book.items.forEach((item, idx) => {
      fullText += `[物品/法宝${idx + 1}：${item.name}]\n`;
      fullText += `${(item.description || '').trim() || '（无描述）'}\n`;
      if (item.authorStatement) {
        fullText += `【作者声明】${item.authorStatement.trim()}\n`;
      }
      fullText += `\n`;
    });
  } else {
    fullText += `（暂无物品列表）\n\n`;
  }

  // 1.6 剧情主支
  fullText += `【6. 剧情主支】\n`;
  fullText += `[核心主线剧情]：\n${book.mainPlot ? book.mainPlot.trim() : '（暂无核心主线设定）'}\n\n`;
  fullText += `[精彩支线剧情]：\n`;
  if (book.subPlots && book.subPlots.length > 0) {
    book.subPlots.forEach((sub, idx) => {
      fullText += `• 支线${idx + 1}《${sub.title}》：${(sub.description || '').trim() || '（无描述）'}\n`;
    });
  } else {
    fullText += `（暂无支线规划）\n`;
  }
  if (book.previousStorySummary && book.previousStorySummary.trim()) {
    fullText += `\n[关键剧情回忆摘要]：\n${book.previousStorySummary.trim()}\n`;
  }
  fullText += `\n`;

  // 1.7 撰写规则
  fullText += `【7. 撰写规则】\n`;
  if (book.writingRules && book.writingRules.length > 0) {
    const outlineRules = book.writingRules.filter(r => r.type === 'outline');
    const bodyRules = book.writingRules.filter(r => r.type === 'body');

    fullText += `[大纲撰写规则]：\n`;
    if (outlineRules.length > 0) {
      outlineRules.forEach((r, idx) => {
        const scope = r.isUniversal ? '通用规则 (全书生效)' : `适用于第 ${r.startChapter} 至第 ${r.endChapter} 章`;
        fullText += `• 规则${idx + 1} (${scope})${r.locked ? ' [锁定]' : ''}：${(r.rule || '').trim()}\n`;
      });
    } else {
      fullText += `（暂无大纲撰写规则）\n`;
    }

    fullText += `\n[正文撰写规则]：\n`;
    if (bodyRules.length > 0) {
      bodyRules.forEach((r, idx) => {
        const scope = r.isUniversal ? '通用规则 (全书生效)' : `适用于第 ${r.startChapter} 至第 ${r.endChapter} 章`;
        fullText += `• 规则${idx + 1} (${scope})${r.locked ? ' [锁定]' : ''}：${(r.rule || '').trim()}\n`;
      });
    } else {
      fullText += `（暂无正文撰写规则）\n`;
    }
  } else {
    fullText += `（暂无撰写规则）\n`;
  }
  fullText += `\n`;

  // 1.8 风格锚点
  fullText += `【8. 风格描点】\n`;
  fullText += `${book.styleAnchor ? book.styleAnchor.trim() : '（暂无风格描点）'}\n\n`;

  // 1.9 读者画像
  fullText += `【9. 读者画像】\n`;
  fullText += `${book.readerPersona ? book.readerPersona.trim() : '（暂无读者画像）'}\n\n`;

  // 1.10 本书立意
  fullText += `【10. 本书立意】\n`;
  fullText += `${book.coreIntention ? book.coreIntention.trim() : '（暂无本书立意）'}\n\n`;

  fullText += `\n`;

  // 覆盖集合 (已按优先级：总纲 ＞ 大纲 ＞ 卷纲 ＞ 段纲 ＞ 章纲 被覆盖的章节序号)
  const coveredChapters = new Set<number>();

  // 2. 总纲规划 (优先级最高：每个总纲覆盖1620章，包含3个大纲 / 18卷卷纲)
  const validGrands = (book.grandOutlines || [])
    .filter(g => g.outline && g.outline.trim().length > 0)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const exportedGrands: Array<{ order: number; title: string; startChapter: number; endChapter: number; outline: string }> = [];

  validGrands.forEach(gr => {
    let startCh = ((gr.order || 1) - 1) * 1620 + 1;
    let endCh = (gr.order || 1) * 1620;

    const titleMatch = gr.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
    if (titleMatch) {
      startCh = parseInt(titleMatch[1], 10);
      endCh = parseInt(titleMatch[2], 10);
    }

    let hasOverlap = false;
    for (let ch = startCh; ch <= endCh; ch++) {
      if (!isTargeted || targetSet.has(ch)) {
        coveredChapters.add(ch);
        hasOverlap = true;
      }
    }

    if (!isTargeted || hasOverlap) {
      exportedGrands.push({
        order: gr.order || 1,
        title: gr.title,
        startChapter: startCh,
        endChapter: endCh,
        outline: gr.outline || ''
      });
    }
  });

  fullText += `┌──────────────────────────────────────────┐\n`;
  fullText += `│                二、 总 纲 规 划           │\n`;
  fullText += `└──────────────────────────────────────────┘\n\n`;
  if (exportedGrands.length > 0) {
    exportedGrands.forEach(eg => {
      fullText += `【总纲：${eg.title}】(涵盖第 ${eg.startChapter} 章 至 第 ${eg.endChapter} 章)\n`;
      fullText += `${eg.outline.trim()}\n\n`;
    });
  } else {
    fullText += `（暂无已生成的总纲）\n\n`;
  }

  // 3. 大纲规划 (优先级第二：每个大纲覆盖540章，未被总纲覆盖的部分)
  const validMacros = (book.macroOutlines || [])
    .filter(m => m.outline && m.outline.trim().length > 0)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const exportedMacros: Array<{ order: number; title: string; startChapter: number; endChapter: number; outline: string }> = [];

  validMacros.forEach(ma => {
    let startCh = ((ma.order || 1) - 1) * 540 + 1;
    let endCh = (ma.order || 1) * 540;

    const titleMatch = ma.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
    if (titleMatch) {
      startCh = parseInt(titleMatch[1], 10);
      endCh = parseInt(titleMatch[2], 10);
    }

    let isFullyCovered = true;
    let hasTargetOverlap = false;
    for (let ch = startCh; ch <= endCh; ch++) {
      if (!isTargeted || targetSet.has(ch)) {
        hasTargetOverlap = true;
        if (!coveredChapters.has(ch)) {
          isFullyCovered = false;
        }
      }
    }

    if ((!isTargeted || hasTargetOverlap) && !isFullyCovered) {
      for (let ch = startCh; ch <= endCh; ch++) {
        if (!isTargeted || targetSet.has(ch)) {
          coveredChapters.add(ch);
        }
      }
      exportedMacros.push({
        order: ma.order || 1,
        title: ma.title,
        startChapter: startCh,
        endChapter: endCh,
        outline: ma.outline || ''
      });
    }
  });

  fullText += `┌──────────────────────────────────────────┐\n`;
  fullText += `│          三、 未被总纲覆盖的大纲         │\n`;
  fullText += `└──────────────────────────────────────────┘\n\n`;
  if (exportedMacros.length > 0) {
    exportedMacros.forEach(em => {
      fullText += `【大纲：${em.title}】(涵盖第 ${em.startChapter} 章 至 第 ${em.endChapter} 章)\n`;
      fullText += `${em.outline.trim()}\n\n`;
    });
  } else {
    fullText += `（无未被总纲覆盖的大纲）\n\n`;
  }

  // 4. 卷纲规划 (优先级第三：每个卷纲覆盖90章，未被总纲与大纲覆盖的部分)
  const validVolumes = (book.volumes || [])
    .filter(v => v.outline && v.outline.trim().length > 0)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const exportedVolumes: Array<{ order: number; title: string; startChapter: number; endChapter: number; outline: string }> = [];

  validVolumes.forEach(vol => {
    let startCh = ((vol.order || 1) - 1) * 90 + 1;
    let endCh = (vol.order || 1) * 90;
    
    const titleMatch = vol.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
    if (titleMatch) {
      startCh = parseInt(titleMatch[1], 10);
      endCh = parseInt(titleMatch[2], 10);
    }

    let isFullyCovered = true;
    let hasTargetOverlap = false;
    for (let ch = startCh; ch <= endCh; ch++) {
      if (!isTargeted || targetSet.has(ch)) {
        hasTargetOverlap = true;
        if (!coveredChapters.has(ch)) {
          isFullyCovered = false;
        }
      }
    }

    if ((!isTargeted || hasTargetOverlap) && !isFullyCovered) {
      for (let ch = startCh; ch <= endCh; ch++) {
        if (!isTargeted || targetSet.has(ch)) {
          coveredChapters.add(ch);
        }
      }
      exportedVolumes.push({
        order: vol.order || 1,
        title: vol.title,
        startChapter: startCh,
        endChapter: endCh,
        outline: vol.outline || ''
      });
    }
  });

  fullText += `┌──────────────────────────────────────────┐\n`;
  fullText += `│      四、 未被总纲与大纲覆盖的卷纲       │\n`;
  fullText += `└──────────────────────────────────────────┘\n\n`;
  if (exportedVolumes.length > 0) {
    exportedVolumes.forEach(ev => {
      fullText += `【卷纲：${ev.title}】(涵盖第 ${ev.startChapter} 章 至 第 ${ev.endChapter} 章)\n`;
      fullText += `${ev.outline.trim()}\n\n`;
    });
  } else {
    fullText += `（无未被总纲与大纲覆盖的卷纲）\n\n`;
  }

  // 5. 段纲规划 (优先级第四：每个段纲覆盖15章，未被更高维度覆盖的部分)
  const validSegments = (book.volumeSegments || [])
    .filter(seg => seg.outline && seg.outline.trim().length > 0)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const exportedSegments: Array<{ order: number; title: string; startChapter: number; endChapter: number; outline: string }> = [];

  validSegments.forEach(seg => {
    let startCh = ((seg.order || 1) - 1) * 15 + 1;
    let endCh = (seg.order || 1) * 15;

    const titleMatch = seg.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
    if (titleMatch) {
      startCh = parseInt(titleMatch[1], 10);
      endCh = parseInt(titleMatch[2], 10);
    }

    let isFullyCovered = true;
    let hasTargetOverlap = false;
    for (let ch = startCh; ch <= endCh; ch++) {
      if (!isTargeted || targetSet.has(ch)) {
        hasTargetOverlap = true;
        if (!coveredChapters.has(ch)) {
          isFullyCovered = false;
        }
      }
    }

    if ((!isTargeted || hasTargetOverlap) && !isFullyCovered) {
      for (let ch = startCh; ch <= endCh; ch++) {
        if (!isTargeted || targetSet.has(ch)) {
          coveredChapters.add(ch);
        }
      }
      exportedSegments.push({
        order: seg.order || 1,
        title: seg.title,
        startChapter: startCh,
        endChapter: endCh,
        outline: seg.outline || ''
      });
    }
  });

  fullText += `┌──────────────────────────────────────────┐\n`;
  fullText += `│       五、 未被更高维度覆盖的段纲        │\n`;
  fullText += `└──────────────────────────────────────────┘\n\n`;
  if (exportedSegments.length > 0) {
    exportedSegments.forEach(es => {
      fullText += `【段纲：${es.title}】(涵盖第 ${es.startChapter} 章 至 第 ${es.endChapter} 章)\n`;
      fullText += `${es.outline.trim()}\n\n`;
    });
  } else {
    fullText += `（无未被更高维度覆盖的段纲）\n\n`;
  }

  // 6. 章纲规划 (优先级第五：单章章纲，未被更高维度覆盖的部分)
  const exportedChapters: Array<{ order: number; title: string; outline: string }> = [];

  targetChapters.forEach((ch, idx) => {
    const orderNum = ch.order || (idx + 1);
    const isCovered = coveredChapters.has(orderNum);
    if (!isCovered) {
      exportedChapters.push({
        order: orderNum,
        title: ch.title,
        outline: ch.outline ? ch.outline.trim() : '（暂无章纲）'
      });
    }
  });

  fullText += `┌──────────────────────────────────────────┐\n`;
  fullText += `│        六、 未被更高维度覆盖的章纲       │\n`;
  fullText += `└──────────────────────────────────────────┘\n\n`;
  if (exportedChapters.length > 0) {
    exportedChapters.forEach(ec => {
      fullText += `【第 ${ec.order} 章 《${ec.title}》章纲】\n`;
      fullText += `${ec.outline}\n\n`;
    });
  } else {
    fullText += `（无未被更高维度覆盖的单章章纲）\n\n`;
  }

  // 7. 最后一章达标正文（字数超过1000字的正文）
  let lastQualifiedChapter: Chapter | null = null;
  for (let i = targetChapters.length - 1; i >= 0; i--) {
    const ch = targetChapters[i];
    const charLength = (ch.content || '').trim().length;
    if (charLength >= 1000) {
      lastQualifiedChapter = ch;
      break;
    }
  }

  fullText += `┌──────────────────────────────────────────┐\n`;
  fullText += `│       七、 最后一章达标正文（≥1000字）    │\n`;
  fullText += `└──────────────────────────────────────────┘\n\n`;
  if (lastQualifiedChapter) {
    const qOrder = lastQualifiedChapter.order || (sortedChapters.indexOf(lastQualifiedChapter) + 1);
    const qLength = (lastQualifiedChapter.content || '').trim().length;
    fullText += `【第 ${qOrder} 章 《${lastQualifiedChapter.title}》 达标正文】(正文字数：${qLength} 字)\n`;
    fullText += `============================================================\n`;
    fullText += `${lastQualifiedChapter.content ? lastQualifiedChapter.content.trim() : ''}\n\n`;
  } else {
    fullText += `（全书暂无字数达到1000字的达标章节正文）\n\n`;
  }

  // 注意：按最高规范，后续规划（后续维度）不参与前文摘要文件的产出
  fullText += `======================== [前文摘要结束] ========================\n`;

  return fullText;
}

// --- Story Summary Evaluation Types & Logic ---
export type StorySummaryStatus = 'normal' | 'missing' | 'error';

export interface StorySummaryEvaluation {
  status: StorySummaryStatus;
  isComplete: boolean;
  reason: string;
  coveredByGrandCount: number;
  coveredByMacroCount: number;
  coveredByVolumeCount: number;
  coveredBySegmentCount: number;
  coveredByChapterCount: number;
  coveredChapterOrders: number[];
  missingChapterOrders: number[];
  lastQualifiedChapterInfo: string;
  hasQualifiedBody: boolean;
  qualifiedChapterOrder?: number;
}

export function evaluateStorySummaryCoverage(book: Book | null, currentChapterIndex?: number): StorySummaryEvaluation {
  if (!book || !book.chapters || book.chapters.length === 0) {
    return {
      status: 'normal',
      isComplete: true,
      reason: '当前书籍暂无前文章节，无需前文覆盖。',
      coveredByGrandCount: 0,
      coveredByMacroCount: 0,
      coveredByVolumeCount: 0,
      coveredBySegmentCount: 0,
      coveredByChapterCount: 0,
      coveredChapterOrders: [],
      missingChapterOrders: [],
      lastQualifiedChapterInfo: '暂无达标正文',
      hasQualifiedBody: false
    };
  }

  const sortedChapters = [...book.chapters].sort((a, b) => (a.order || 0) - (b.order || 0));
  const targetChapters = typeof currentChapterIndex === 'number' && currentChapterIndex > 0 && currentChapterIndex <= sortedChapters.length
    ? sortedChapters.slice(0, currentChapterIndex)
    : sortedChapters;

  const targetOrders = targetChapters.map((ch, idx) => ch.order || (idx + 1));
  const targetSet = new Set(targetOrders);

  // 优先级：总纲 ＞ 大纲 ＞ 卷纲 ＞ 段纲 ＞ 章纲
  // 1. Grand Outline (总纲 coverage)
  const coveredByGrand = new Set<number>();
  let grandCount = 0;
  (book.grandOutlines || []).filter(g => g.outline && g.outline.trim().length > 0).forEach(gr => {
    let startCh = ((gr.order || 1) - 1) * 1620 + 1;
    let endCh = (gr.order || 1) * 1620;
    const titleMatch = gr.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
    if (titleMatch) {
      startCh = parseInt(titleMatch[1], 10);
      endCh = parseInt(titleMatch[2], 10);
    }
    let hasMatch = false;
    for (let ch = startCh; ch <= endCh; ch++) {
      if (targetSet.has(ch)) {
        coveredByGrand.add(ch);
        hasMatch = true;
      }
    }
    if (hasMatch) grandCount++;
  });

  // 2. Macro Outline (大纲 coverage)
  const coveredByMacro = new Set<number>();
  let macroCount = 0;
  (book.macroOutlines || []).filter(m => m.outline && m.outline.trim().length > 0).forEach(ma => {
    let startCh = ((ma.order || 1) - 1) * 540 + 1;
    let endCh = (ma.order || 1) * 540;
    const titleMatch = ma.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
    if (titleMatch) {
      startCh = parseInt(titleMatch[1], 10);
      endCh = parseInt(titleMatch[2], 10);
    }
    let hasMatch = false;
    for (let ch = startCh; ch <= endCh; ch++) {
      if (targetSet.has(ch) && !coveredByGrand.has(ch)) {
        coveredByMacro.add(ch);
        hasMatch = true;
      }
    }
    if (hasMatch) macroCount++;
  });

  // 3. Volume coverage (卷纲 coverage)
  const coveredByVolume = new Set<number>();
  let volumeCount = 0;
  (book.volumes || []).filter(v => v.outline && v.outline.trim().length > 0).forEach(vol => {
    let startCh = ((vol.order || 1) - 1) * 90 + 1;
    let endCh = (vol.order || 1) * 90;
    const titleMatch = vol.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
    if (titleMatch) {
      startCh = parseInt(titleMatch[1], 10);
      endCh = parseInt(titleMatch[2], 10);
    }
    let hasMatch = false;
    for (let ch = startCh; ch <= endCh; ch++) {
      if (targetSet.has(ch) && !coveredByGrand.has(ch) && !coveredByMacro.has(ch)) {
        coveredByVolume.add(ch);
        hasMatch = true;
      }
    }
    if (hasMatch) volumeCount++;
  });

  // 4. Segment coverage (段纲 coverage)
  const coveredBySegment = new Set<number>();
  let segmentCount = 0;
  (book.volumeSegments || []).filter(seg => seg.outline && seg.outline.trim().length > 0).forEach(seg => {
    let startCh = ((seg.order || 1) - 1) * 15 + 1;
    let endCh = (seg.order || 1) * 15;
    const titleMatch = seg.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
    if (titleMatch) {
      startCh = parseInt(titleMatch[1], 10);
      endCh = parseInt(titleMatch[2], 10);
    }
    let hasTarget = false;
    for (let ch = startCh; ch <= endCh; ch++) {
      if (targetSet.has(ch) && !coveredByGrand.has(ch) && !coveredByMacro.has(ch) && !coveredByVolume.has(ch)) {
        coveredBySegment.add(ch);
        hasTarget = true;
      }
    }
    if (hasTarget) segmentCount++;
  });

  // 5. Chapter Outline coverage (章纲 coverage)
  const coveredByChapterOutline = new Set<number>();
  targetChapters.forEach((ch, idx) => {
    const orderNum = ch.order || (idx + 1);
    if (!coveredByGrand.has(orderNum) && !coveredByMacro.has(orderNum) && !coveredByVolume.has(orderNum) && !coveredBySegment.has(orderNum)) {
      if (ch.outline && ch.outline.trim().length > 0) {
        coveredByChapterOutline.add(orderNum);
      }
    }
  });

  // Missing orders calculation
  const missingOrders: number[] = [];
  targetOrders.forEach(order => {
    if (
      !coveredByGrand.has(order) && 
      !coveredByMacro.has(order) && 
      !coveredByVolume.has(order) && 
      !coveredBySegment.has(order) && 
      !coveredByChapterOutline.has(order)
    ) {
      missingOrders.push(order);
    }
  });

  // Last qualified chapter (>= 1000 characters)
  let lastQualifiedChapter: Chapter | null = null;
  for (let i = sortedChapters.length - 1; i >= 0; i--) {
    const ch = sortedChapters[i];
    const charLength = (ch.content || '').trim().length;
    if (charLength >= 1000) {
      lastQualifiedChapter = ch;
      break;
    }
  }

  const isComplete = targetOrders.length === 0 || missingOrders.length === 0;
  const qOrder = lastQualifiedChapter ? (lastQualifiedChapter.order || (sortedChapters.indexOf(lastQualifiedChapter) + 1)) : 0;
  const qWords = lastQualifiedChapter ? (lastQualifiedChapter.content || '').trim().length : 0;
  const lastQualifiedChapterInfo = lastQualifiedChapter
    ? `第 ${qOrder} 章 《${lastQualifiedChapter.title}》 (${qWords}字)`
    : '暂无达标正文 (无章节≥1000字)';

  return {
    status: isComplete ? 'normal' : 'missing',
    isComplete,
    reason: isComplete
      ? `前文 ${targetOrders.length} 章剧情已全部被总纲/大纲/卷纲/段纲/章纲完整覆盖。`
      : `前文存在未被总纲、大纲、卷纲、段纲或章纲覆盖的章节：第 ${missingOrders.join('、')} 章`,
    coveredByGrandCount: grandCount,
    coveredByMacroCount: macroCount,
    coveredByVolumeCount: volumeCount,
    coveredBySegmentCount: segmentCount,
    coveredByChapterCount: coveredByChapterOutline.size,
    coveredChapterOrders: Array.from(new Set([...coveredByGrand, ...coveredByMacro, ...coveredByVolume, ...coveredBySegment, ...coveredByChapterOutline])),
    missingChapterOrders: missingOrders,
    lastQualifiedChapterInfo,
    hasQualifiedBody: !!lastQualifiedChapter,
    qualifiedChapterOrder: lastQualifiedChapter ? qOrder : undefined
  };
}

// 自动修剪与模糊闭合被截断或不完整的 JSON 字符串
function repairTruncatedJson(str: string): string {
  let s = str.trim();
  s = s.replace(/```.*$/, '').trim();
  let inString = false;
  let escape = false;
  const stack: string[] = [];
  
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (c === '\\') {
      escape = true;
      continue;
    }
    if (c === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (c === '{' || c === '[') {
        stack.push(c);
      } else if (c === '}') {
        if (stack.length && stack[stack.length - 1] === '{') stack.pop();
      } else if (c === ']') {
        if (stack.length && stack[stack.length - 1] === '[') stack.pop();
      }
    }
  }

  if (inString) {
    s += '"';
  }

  while (stack.length > 0) {
    const top = stack.pop();
    if (top === '{') s += '}';
    else if (top === '[') s += ']';
  }

  return s;
}

// 清除回复中用于静默机器执行的 JSON 代码块或引导点击词汇，保持对话文字纯净优美
function cleanDisplayMessage(text: string): string {
  if (!text) return "";
  // 去除完整代码块
  let cleaned = text.replace(/```(?:json)?\s*[\s\S]*?```/gi, '').trim();
  // 去除末尾正在流式输出中尚未闭合的代码块
  cleaned = cleaned.replace(/```(?:json)?\s*[\s\S]*$/gi, '').trim();
  // 去除裸露的 {"update": ...}
  cleaned = cleaned.replace(/\{\s*"update"\s*:[\s\S]*$/i, '').trim();
  // 去除可能遗留的“请点击立即应用修改”等间接修改词汇
  cleaned = cleaned.replace(/请(?:务必)?点击[「『"“]?立即应用修改[」』"”]?(?:来确认)?/g, '');
  cleaned = cleaned.replace(/请(?:点击)?下方[卡片按钮确认]+(?:来应用|确认)?/g, '');
  return cleaned.trim() || (text.includes('"update"') ? "已直接为您将修改与创作内容同步保存至全书。" : text);
}

// 直接解析并即时更新全书各模块，生成直观的人性化更新摘要
function parseAndApplyDirectUpdate(fullText: string, onUpdate: (u: any) => void): string | null {
  if (!fullText) return null;

  const match = fullText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i) || fullText.match(/({[\s\S]*"update"[\s\S]*})/i);
  let jsonStr = match ? (match[1] || match[0]) : '';
  
  if (!jsonStr) {
    const partialMatch = fullText.match(/```(?:json)?\s*({[\s\S]*)$/i) || fullText.match(/({\s*"update"[\s\S]*)$/i);
    if (partialMatch) {
      jsonStr = partialMatch[1];
    }
  }

  if (!jsonStr) return null;

  let parsed: any = null;
  try {
    parsed = JSON.parse(jsonStr.trim());
  } catch (e) {
    try {
      const repaired = repairTruncatedJson(jsonStr.trim());
      parsed = JSON.parse(repaired);
    } catch (e2) {
      console.warn("Could not parse AI update JSON:", e2);
    }
  }

  if (parsed && parsed.update) {
    // 🔥 直接且无缝地将修改应用至全书（宪章、大纲、正文等模块全部生效）
    onUpdate(parsed.update);
    
    // 生成简洁直观的已更新模块标签
    const updates = parsed.update;
    const items: string[] = [];
    if (updates.chapters && Array.isArray(updates.chapters)) {
      updates.chapters.forEach((c: any) => {
        if (c._delete) {
          items.push(`删除章节(${c.title || c.id})`);
        } else if (c.content && c.title) {
          items.push(`正文与大纲: ${c.title}`);
        } else if (c.content) {
          items.push(`更新正文(${c.title || `第${c.order || ''}章`})`);
        } else if (c.outline) {
          items.push(`更新章纲(${c.title || `第${c.order || ''}章`})`);
        } else {
          items.push(`章节(${c.title || c.id})`);
        }
      });
    }
    if (updates.constitution !== undefined || updates.constitution_patches) {
      items.push('核心宪章');
    }
    if (updates.fullOutline !== undefined || updates.fullOutline_patches) {
      items.push('全书大纲');
    }
    if (updates.volumes && updates.volumes.length > 0) {
      items.push(`分卷卷纲(${updates.volumes.length}卷)`);
    }
    if (updates.segments && updates.segments.length > 0) {
      items.push(`分段段纲(${updates.segments.length}段)`);
    }
    if (updates.characters && updates.characters.length > 0) {
      items.push(`角色设定(${updates.characters.map((x: any) => x.name).filter(Boolean).slice(0, 3).join('、') || updates.characters.length + '人'})`);
    }
    if (updates.settingsCards && updates.settingsCards.length > 0) {
      items.push(`设定卡(${updates.settingsCards.map((x: any) => x.title).filter(Boolean).slice(0, 3).join('、') || updates.settingsCards.length + '张'})`);
    }
    if (updates.items && updates.items.length > 0) {
      items.push(`物品法宝(${updates.items.length}件)`);
    }
    if (updates.writingRules && updates.writingRules.length > 0) {
      items.push('写作规则');
    }
    if (updates.mainPlot !== undefined || updates.subPlots) {
      items.push('主支线剧情');
    }
    if (updates.style !== undefined) {
      items.push('文风设定');
    }

    return items.length > 0 ? items.join(' · ') : '全书相关设定与正文已同步更新';
  }

  return null;
}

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

function AssistantOverlay({ 
  isOpen, 
  onClose, 
  book, 
  currentIndex, 
  onUpdate,
  pendingPrompt,
  onClearPendingPrompt
}: { 
  isOpen: boolean, 
  onClose: () => void, 
  book: Book | null, 
  currentIndex: number, 
  onUpdate: (updates: any) => void,
  pendingPrompt?: string | null,
  onClearPendingPrompt?: () => void
}) {
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant', content: string, appliedSummary?: string }[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStatusText, setLoadingStatusText] = useState('AI 正在深度理解前文并全力推演创作中，请稍候...');
  const [directUpdateToast, setDirectUpdateToast] = useState<string | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  // Story summary evaluation state & runtime error tracking
  const [summaryEvaluation, setSummaryEvaluation] = useState<StorySummaryEvaluation>(() => evaluateStorySummaryCoverage(book, currentIndex));
  const [runtimeSummaryStatus, setRuntimeSummaryStatus] = useState<StorySummaryStatus | null>(null);
  const [runtimeSummaryError, setRuntimeSummaryError] = useState<string>('');
  const [showSummaryDetailsModal, setShowSummaryDetailsModal] = useState(false);
  const [summaryPreviewText, setSummaryPreviewText] = useState('');
  const [summaryCopied, setSummaryCopied] = useState(false);

  // 运行机制模式：'summary' (前文摘要机制) 或 'full_book' (全书机制)
  const [contextMechanism, setContextMechanism] = useState<'summary' | 'full_book'>(() => {
    return (localStorage.getItem('novelist_chat_context_mechanism') as 'summary' | 'full_book') || 'summary';
  });

  const handleToggleMechanism = () => {
    const next = contextMechanism === 'summary' ? 'full_book' : 'summary';
    setContextMechanism(next);
    safeLocalStorageSet('novelist_chat_context_mechanism', next);
    if (next === 'full_book') {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: "📚 **已切换为「全书机制」**！\n我已激活对本书的最高感知与编辑权限，可以深度查阅并全权编辑全书的**核心宪章、全书大纲、分卷卷纲、分段段纲、各章章纲以及全书所有章节正文**。您可以让我分析全书伏笔与时空脉络，或指令我直接编辑修改全书任意内容。"
      }]);
    } else {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: "⚡ **已切换回「前文摘要机制」**！\n我将优先基于精炼自动化前文摘要与核心骨架文件进行高速、低功耗、高质量的交互与正文续写。"
      }]);
    }
  };

  // 双重事件防护：长按清空聊天历史记录
  const longPressTimer = useRef<any>(null);
  const isLongPressed = useRef(false);

  // "续" button states & persistence
  const [showXuEditModal, setShowXuEditModal] = useState(false);
  const [xuBaseContent, setXuBaseContent] = useState(() => {
    const saved = localStorage.getItem(`xu_base_content_${book?.id || 'default'}`);
    if (saved) return saved;
    return `生成第x章，要求：延续已有的小说正文风格生成后续内容，要让人觉得有意思，想要一直追读。风格要求：轻松休闲，可以适当增加搞笑无厘头无节操猎奇逆天等文风属性，注意是适当，不是每一章都必须包含搞笑无厘头无节操猎奇逆天的文风属性。节奏要求：不要水文，不要赘述前文已有剧情。字数要求：每一章两千字左右。`;
  });
  const [xuStyleAnchor, setXuStyleAnchor] = useState(() => {
    const saved = localStorage.getItem(`xu_style_anchor_${book?.id || 'default'}`);
    if (saved) return saved;
    return `男主回归镇妖部（妖）总部，发现自己的小弟已经沉迷网络，嘴馋的沉迷商城，闲不住爱八卦的沉迷聊天，他不禁笑道，果然，有网瘾不是他的问题。然后他看了一眼自己的通讯符，发现司天监的人又跟自己发送了信息，提议说将商城中的稀世物品中增设通讯符这个物品。看到这男主卧槽了一声，男主才发现自己忘了这茬，于是回复好的，然后立马在商城的稀世物品类别中上架了通讯符。随后男主坐在桌子旁边，跟自己的员工一起沉迷网络，不同于其他人，他不仅是在聊天，还是在思考如何将地球那一套完整的网络娱乐与办公软件搬运到通讯符上，比如给通讯符增加拍照和录视频功能，那么短视频平台就快了，除此之外，还有游戏！音乐！小说！男主看着眼前的通讯符，脑中的无数想法喷涌而出！改！只要这通讯符改造好了，那它没必要回归地球了！男主立马唤出魂车终端，说明了自己的想法，结果高达十法尘的升级费用劝退了男主，男主不死心，转而询问低成本的方法，魂车给出了蜂窝网络信息传输站台（在全世界布满传输站台，解决通讯符的大数据传输问题）的制造方法和维持网络传输的操作方法（站台需要有稳定的法力供给，可以是天材地宝也可以修士输入法力，目前最合适的是修士输入法力），以及升级版的通讯符制造方法，男主瞬间明悟！他之前都是在干嘛！直接买产品！明明可以直接拿到制造说明书的他，却在直接买产品！虽然肉疼之前的沙币行为，但男主还是接受了魂车的给出的通讯费和网络传输站台的制造方法，这么一琢磨，要基建传输站台和升级版通讯符还得回京城一趟…\n卧槽，又得两头跑，男主晕了。`;
  });

  // Watch for book or chapter index changes to evaluate summary coverage
  useEffect(() => {
    if (book) {
      const evaluation = evaluateStorySummaryCoverage(book, currentIndex);
      setSummaryEvaluation(evaluation);
      setRuntimeSummaryStatus(null);
      setRuntimeSummaryError('');
    }
  }, [book, currentIndex, isOpen]);

  // Watch for book changes to load stored values from localStorage
  useEffect(() => {
    if (book?.id) {
      const storedBase = localStorage.getItem(`xu_base_content_${book.id}`);
      setXuBaseContent(storedBase || `生成第x章，要求：延续已有的小说正文风格生成后续内容，要让人觉得有意思，想要一直追读。风格要求：轻松休闲，可以适当增加搞笑无厘头无节操猎奇逆天等文风属性，注意是适当，不是每一章都必须包含搞笑无厘头无节操猎奇逆天的文风属性。节奏要求：不要水文，不要赘述前文已有剧情。字数要求：每一章两千字左右。`);
      const storedStyle = localStorage.getItem(`xu_style_anchor_${book.id}`);
      setXuStyleAnchor(storedStyle || `男主回归镇妖部（妖）总部，发现自己的小弟已经沉迷网络，嘴馋的沉迷商城，闲不住爱八卦的沉迷聊天，他不禁笑道，果然，有网瘾不是他的问题。然后他看了一眼自己的通讯符，发现司天监的人又跟自己发送了信息，提议说将商城中的稀世物品中增设通讯符这个物品。看到这男主卧槽了一声，男主才发现自己忘了这茬，于是回复好的，然后立马在商城的稀世物品类别中上架了通讯符。随后男主坐在桌子旁边，跟自己的员工一起沉迷网络，不同于其他人，他不仅是在聊天，还是在思考如何将地球那一套完整的网络娱乐与办公软件搬运到通讯符上，比如给通讯符增加拍照和录视频功能，那么短视频平台就快了，除此之外，还有游戏！音乐！小说！男主看着眼前的通讯符，脑中的无数想法喷涌而出！改！只要这通讯符改造好了，那它没必要回归地球了！男主立马唤出魂车终端，说明了自己的想法，结果高达十法尘的升级费用劝退了男主，男主不死心，转而询问低成本的方法，魂车给出了蜂窝网络信息传输站台（在全世界布满传输站台，解决通讯符的大数据传输问题）的制造方法和维持网络传输的操作方法（站台需要有稳定的法力供给，可以是天材地宝也可以修士输入法力，目前最合适的是修士输入法力），以及升级版的通讯符制造方法，男主瞬间明悟！他之前都是在干嘛！直接买产品！明明可以直接拿到制造说明书的他，却在直接买产品！虽然肉疼之前的沙币行为，但男主还是接受了魂车的给出的通讯费 and 网络传输站台的制造方法，这么一琢磨，要基建传输站台和升级版通讯符还得回京城一趟…\n卧槽，又得两头跑，男主晕了。`);
    }
  }, [book?.id]);

  // Support ESC key to exit full-screen
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showXuEditModal) {
          setShowXuEditModal(false);
        } else if (showSummaryDetailsModal) {
          setShowSummaryDetailsModal(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showXuEditModal, showSummaryDetailsModal, onClose]);

  const xuPressTimer = useRef<any>(null);
  const isXuLongPressed = useRef(false);

  const startXuPress = (e: any) => {
    if ('button' in e && e.button !== 0) return;
    isXuLongPressed.current = false;
    xuPressTimer.current = setTimeout(() => {
      isXuLongPressed.current = true;
      setShowXuEditModal(true);
    }, 600); // 600 milliseconds long press triggers prompt edit modal
  };

  const endXuPress = (e: any) => {
    if (xuPressTimer.current) {
      clearTimeout(xuPressTimer.current);
      xuPressTimer.current = null;
    }
  };

  const getEffectiveBaseContent = () => {
    const maxOrder = book?.chapters && book.chapters.length > 0 
      ? Math.max(...book.chapters.map(c => c.order || 0))
      : 0;
    const nextChapterNum = maxOrder + 1;
    
    let content = xuBaseContent.trim();
    if (!content) {
      content = `生成第x章，要求：延续已有的小说正文风格生成后续内容，要让人觉得有意思，想要一直追读。风格要求：轻松休闲，可以适当增加搞笑无厘头无节操猎奇逆天等文风属性，注意是适当，不是每一章都必须包含搞笑无厘头无节操猎奇逆天的文风属性。节奏要求：不要水文，不要赘述前文已有剧情。字数要求：每一章两千字左右。`;
    }

    // Replace placeholders dynamically with correct next chapter number
    content = content.replace(/生成第\s*(x|X|\d+)(（[^)]*）|[(][^)]*[)])?\s*章/g, `生成第${nextChapterNum}章`);
    content = content.replace(/生成第\s*(x|X|\d+)(（[^）]*）)?\s*章/g, `生成第${nextChapterNum}章`);
    content = content.replace(/第\s*(x|X|\d+)(（[^)]*）|[(][^)]*[)])?\s*章/g, `第${nextChapterNum}章`);
    content = content.replace(/第\s*(x|X|\d+)(（[^）]*）)?\s*章/g, `第${nextChapterNum}章`);
    return content;
  };

  const getEffectiveStyleAnchor = () => {
    if (xuStyleAnchor.trim()) {
      return xuStyleAnchor;
    }
    return `男主回归镇妖部（妖）总部，发现自己的小弟已经沉迷网络，嘴馋的沉迷商城，闲不住爱八卦的沉迷聊天，他不禁笑道，果然，有网瘾不是他的问题。然后他看了一眼自己的通讯符，发现司天监的人又跟自己发送了信息，提议说将商城中的稀世物品中增设通讯符这个物品。看到这男主卧槽了一声，男主才发现自己忘了这茬，于是回复好的，然后立马在商城的稀世物品类别中上架了通讯符。随后男主坐在桌子旁边，跟自己的员工一起沉迷网络，不同于其他人，他不仅是在聊天，还是在思考如何将地球那一套完整的网络娱乐与办公软件搬运到通讯符上，比如给通讯符增加拍照和录视频功能，那么短视频平台就快了，除此之外，还有游戏！音乐！小说！男主看着眼前的通讯符，脑中的无数想法喷涌而出！改！只要这通讯符改造好了，那它没必要回归地球了！男主立马唤出魂车终端，说明了自己的想法，结果高达十法尘的升级费用劝退了男主，男主不死心，转而询问低成本的方法，魂车给出了蜂窝网络信息传输站台（在全世界布满传输站台，解决通讯符的大数据传输问题）的制造方法和维持网络传输的操作方法（站台需要有稳定的法力供给，可以是天材地宝也可以修士输入法力，目前最合适的是修士输入法力），以及升级版的通讯符制造方法，男主瞬间明悟！他之前都是在干嘛！直接买产品！明明可以直接拿到制造说明书的他，却在直接买产品！虽然肉疼之前的沙币行为，但男主还是接受了魂车的给出的通讯费和网络传输站台的制造方法，这么一琢磨，要基建传输站台和升级版通讯符还得回京城一趟…\n卧槽，又得两头跑，男主晕了。`;
  };

  const startPress = (e: any) => {
    if ('button' in e && e.button !== 0) return;
    isLongPressed.current = false;
    longPressTimer.current = setTimeout(() => {
      isLongPressed.current = true;
      setMessages([{ role: 'assistant', content: "✨ 聊天历史记录已成功清除，AI 助手已重置对话上下文。" }]);
      setDirectUpdateToast(null);
    }, 800); // 长按 800 毫秒触发清空
  };

  const endPress = (e: any) => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleButtonClick = (e: any) => {
    if (isLongPressed.current) {
      e.preventDefault();
      e.stopPropagation();
      isLongPressed.current = false;
      return;
    }
    handleSend();
  };

  const handleXuClick = (e: any) => {
    if (isXuLongPressed.current) {
      e.preventDefault();
      e.stopPropagation();
      isXuLongPressed.current = false;
      return;
    }
    handleXuSend();
  };

  const handleXuSend = async () => {
    if (!book) return;
    setIsLoading(true);

    const baseVal = getEffectiveBaseContent();
    const anchorVal = getEffectiveStyleAnchor();

    // Append a temporary loading notification to guide the user visually.
    setMessages(prev => [...prev, { 
      role: 'assistant', 
      content: "🤖 正在结合您的「后续剧情风格锚点」、前文正文与设定大纲深度推演下章剧情概括..." 
    }]);

    try {
      const activeModelId = localStorage.getItem('novelist_active_model_id') || 'gemini-3.5-flash';
      const savedCustomModels = localStorage.getItem('novelist_custom_models');
      let customModels: any[] = [];
      if (savedCustomModels) {
        try { customModels = JSON.parse(savedCustomModels); } catch (e) {}
      }
      if (!Array.isArray(customModels)) customModels = [];
      let modelConfig = customModels.find((m: any) => m.id === activeModelId);
      if (!modelConfig && activeModelId === 'gemini-3.5-flash') {
        modelConfig = { id: 'gemini-3.5-flash', provider: 'gemini', modelName: 'gemini-3.5-flash' };
      }

      // Query server-side to generate plot structure congruent with style anchor
      const response = await fetch('/api/ai/xu-xie-guide', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          book,
          baseContent: baseVal,
          styleAnchor: anchorVal,
          modelConfig
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || '生成后续剧情概括发生错误');
      }

      const data = await response.json();
      const generatedGuide = data.generatedGuide || '';

      // Clear the loading message from list
      setMessages(prev => {
        if (prev.length > 0 && prev[prev.length - 1].content.includes("深度推演下章剧情")) {
          return prev.slice(0, -1);
        }
        return prev;
      });

      const constructedPrompt = `${baseVal}\n后续剧情：${generatedGuide}`;
      await handleSend(constructedPrompt);
    } catch (err: any) {
      console.error("Failed to fetch plot guide:", err);
      // Fallback: clear loading first
      setMessages(prev => {
        if (prev.length > 0 && prev[prev.length - 1].content.includes("深度推演下章剧情")) {
          return prev.slice(0, -1);
        }
        return prev;
      });
      // Send fallback base outline prompt
      const fallbackPrompt = `${baseVal}\n后续剧情：${anchorVal}`;
      await handleSend(fallbackPrompt);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSend = async (customText?: string, clearHistory: boolean = false) => {
    const activeText = customText !== undefined ? customText : input;
    if (!activeText.trim() || !book) return;
    const userMsg = activeText;
    const initialMessages = clearHistory 
      ? [{ role: 'user' as const, content: userMsg }] 
      : [...messages, { role: 'user' as const, content: userMsg }];
    setMessages(initialMessages);
    if (customText === undefined) {
      setInput('');
    }
    setIsLoading(true);

    const activeModelId = localStorage.getItem('novelist_active_model_id') || 'gemini-3.5-flash';
    const savedCustomModels = localStorage.getItem('novelist_custom_models');
    let customModels: any[] = [];
    if (savedCustomModels) {
      try { 
        const parsed = JSON.parse(savedCustomModels); 
        if (Array.isArray(parsed) && parsed.length > 0) customModels = parsed;
      } catch (e) {}
    }
    if (customModels.length === 0) {
      customModels = [
        {
          id: 'gemini-3.5-flash',
          name: '系统内置 Gemini 3.5 Flash',
          provider: 'gemini',
          modelName: 'gemini-3.5-flash',
          apiKey: '',
          remainingTokens: 20
        },
        {
          id: 'deepseek-v4-flash',
          name: 'DeepSeek v4 Flash (常备)',
          provider: 'deepseek',
          modelName: 'deepseek-v4-flash',
          apiKey: 'sk-54d86caf02994562a6ac7dff6d15babd',
          baseUrl: 'https://api.deepseek.com',
          remainingTokens: 100000000
        }
      ];
    }
    const activeModel = customModels.find((m: any) => m.id === activeModelId) || customModels[0] || {
      id: 'gemini-3.5-flash',
      name: '系统内置 Gemini 3.5 Flash',
      provider: 'gemini',
      modelName: 'gemini-3.5-flash',
      apiKey: '',
      remainingTokens: 20
    };

    // 1. Programmatic coverage evaluation check
    const currentEval = evaluateStorySummaryCoverage(book, currentIndex);
    setSummaryEvaluation(currentEval);

    let generatedSummaryText = '';
    let isSummaryModeActive = false;

    if (currentEval.isComplete) {
      try {
        generatedSummaryText = generateStorySummaryText(book);
        if (generatedSummaryText && generatedSummaryText.trim().length > 30) {
          isSummaryModeActive = true;
          setSummaryPreviewText(generatedSummaryText);
          setRuntimeSummaryStatus('normal');
          setRuntimeSummaryError('');
        } else {
          setRuntimeSummaryStatus('missing');
          setRuntimeSummaryError('提取的前文摘要内容为空');
        }
      } catch (e: any) {
        console.warn("自动化生成前文摘要失败，将自动使用全书完整上下文兜底:", e);
        setRuntimeSummaryStatus('error');
        setRuntimeSummaryError(e?.message || '前文摘要提取过程发生未知异常');
      }
    } else {
      // 缺失：程序化自动判定前文未被完整覆盖，直接走兜底
      setRuntimeSummaryStatus('missing');
      setRuntimeSummaryError(currentEval.reason);
    }

    try {
      const contextPayload = {
        storySummary: generatedSummaryText,
        useStorySummaryMode: contextMechanism === 'summary' && isSummaryModeActive,
        mechanism: contextMechanism,
        constitution: book.constitution,
        constitutionAuthorStatement: book.constitutionAuthorStatement,
        fullOutline: book.fullOutline,
        volumes: book.volumes || [],
        segments: book.segments || [],
        characters: book.characters || [],
        items: book.items || [],
        mainPlot: book.mainPlot || '',
        subPlots: book.subPlots || [],
        settingsCards: book.settingsCards || [],
        writingRules: book.writingRules || [],
        chapters: (book.chapters || []).map(c => ({
          id: c.id,
          title: c.title,
          outline: c.outline || '',
          structuredOutline: c.structuredOutline || '',
          content: c.content || '',
          order: c.order
        })),
        currentContent: book.chapters?.[currentIndex]?.content || '',
        currentChapterTitle: book.chapters?.[currentIndex]?.title || '',
        currentChapterIndex: currentIndex
      };

      setLoadingStatusText('AI 正在深度理解前文并全力推演创作中，请稍候...');

      const response = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: initialMessages,
          modelConfig: activeModel,
          context: contextPayload
        })
      });

      if (!response.ok) {
        let errorMsg = `服务器错误: ${response.status}`;
        try {
          const errorData = await response.json();
          if (errorData.error) errorMsg = errorData.error;
        } catch (e) {}
        if (isSummaryModeActive) {
          setRuntimeSummaryStatus('error');
          setRuntimeSummaryError(`模型调用响应失败: ${errorMsg}`);
        }
        throw new Error(errorMsg);
      }

      // Read response stream
      const reader = response.body?.getReader();
      const decoder = new TextDecoder("utf-8");
      let receivedText = "";

      // Add an initial empty message for the assistant
      setMessages(prev => [...prev, { role: 'assistant', content: "" }]);

      if (reader) {
        let done = false;
        while (!done) {
          const { value, done: doneReading } = await reader.read();
          done = doneReading;
          const chunkValue = decoder.decode(value || new Uint8Array(), { stream: !done });
          receivedText += chunkValue;

          // 实时将纯净文本呈现给用户（隐藏正在流式输出的静默机器 JSON 代码块，避免出现特殊字符）
          const liveDisplay = cleanDisplayMessage(receivedText);
          setMessages(prev => {
            const updated = [...prev];
            if (updated.length > 0 && updated[updated.length - 1].role === 'assistant') {
              updated[updated.length - 1] = { 
                role: 'assistant', 
                content: liveDisplay || receivedText 
              };
            }
            return updated;
          });
        }
      }

      // 🔥【双重保险自动接力机制】：检查任务是否由于模型上限或网络流提前终止而尚未彻底完成
      // 即使模型到达了最大输出限制，也会自动调动模型继续完成任务，直至全部正文与全书编辑彻底闭合完成，期间不截断中断，无需用户手动操作！
      let autoContinueRounds = 0;
      const MAX_CLIENT_AUTO_ROUNDS = 5;

      while (isTaskIncomplete(receivedText) && autoContinueRounds < MAX_CLIENT_AUTO_ROUNDS) {
        autoContinueRounds++;
        setLoadingStatusText(`⚡ 达到单次字符上限，AI 正在自动无缝接力续写（第 ${autoContinueRounds} 轮），直至任务彻底完成...`);

        const lastAnchor = receivedText.slice(-60);
        const continuationPrompt = `【系统无缝自动接力指令 - 任务未完成】：
你上一段输出在「${lastAnchor}」处因达到模型输出字符上限中断。
【必须遵守的规则】：
1. 绝对严禁任何寒暄、废话、问候或说明（严禁输出任何“好的”、“接着上文”等，一个字都不要多说！）。
2. 从上述断点处直接紧接着输出剩余字符！
3. 若在 JSON 字符串内截断，直接续写剩余正文，最后完整闭合所有引号、括号和 \`\`\` 标记！直至本次全书编辑任务彻底全部完成！`;

        try {
          const contRes = await fetch('/api/ai/assistant', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messages: [
                ...initialMessages,
                { role: 'assistant', content: receivedText },
                { role: 'user', content: continuationPrompt }
              ],
              modelConfig: activeModel,
              context: contextPayload
            })
          });

          if (!contRes.ok) break;

          const contReader = contRes.body?.getReader();
          if (!contReader) break;

          let contDone = false;
          let isFirstContChunk = true;
          while (!contDone) {
            const { value, done: doneReading } = await contReader.read();
            contDone = doneReading;
            let chunkVal = decoder.decode(value || new Uint8Array(), { stream: !contDone });
            if (isFirstContChunk && chunkVal) {
              chunkVal = cleanContinuationChunkPrefix(chunkVal, true);
              isFirstContChunk = false;
            }
            receivedText += chunkVal;

            const liveDisplay = cleanDisplayMessage(receivedText);
            setMessages(prev => {
              const updated = [...prev];
              if (updated.length > 0 && updated[updated.length - 1].role === 'assistant') {
                updated[updated.length - 1] = { 
                  role: 'assistant', 
                  content: liveDisplay || receivedText 
                };
              }
              return updated;
            });
          }

          // 每次接力后检测任务是否已经闭合并成功更新全书
          const currentSummary = parseAndApplyDirectUpdate(receivedText, onUpdate);
          if (currentSummary && !isTaskIncomplete(receivedText)) {
            break; // 任务已彻底完成
          }
        } catch (contErr) {
          console.warn("Auto-continue round failed:", contErr);
          break;
        }
      }

      // Deduct from remaining tokens on success
      try {
        const updatedModels = customModels.map((m: any) => {
          if (m.id === activeModel.id) {
            const remaining = m.id === 'gemini-3.5-flash'
              ? Math.max(0, (m.remainingTokens ?? 20) - 1)
              : Math.max(0, (m.remainingTokens ?? 1000000) - 3000);
            return { ...m, remainingTokens: remaining };
          }
          return m;
        });
        safeLocalStorageSet('novelist_custom_models', JSON.stringify(updatedModels));
      } catch (e) {}

      if (!receivedText.trim()) {
        setMessages(prev => {
          const updated = [...prev];
          if (updated.length > 0 && updated[updated.length - 1].role === 'assistant') {
            updated[updated.length - 1] = { role: 'assistant', content: "收到空回复，请重试。" };
          }
          return updated;
        });
        setIsLoading(false);
        return;
      }

      // 🔥【全书直接编辑】：直接自动解析并生效至全书对应模块（宪章、大纲、正文等），无需用户点击确认！
      const appliedSummary = parseAndApplyDirectUpdate(receivedText, onUpdate);
      const finalCleanContent = cleanDisplayMessage(receivedText);

      setMessages(prev => {
        const updated = [...prev];
        if (updated.length > 0 && updated[updated.length - 1].role === 'assistant') {
          updated[updated.length - 1] = { 
            role: 'assistant', 
            content: finalCleanContent,
            appliedSummary: appliedSummary || undefined
          };
        }
        return updated;
      });

      if (appliedSummary) {
        setDirectUpdateToast(`⚡ 全书内容已直接同步编辑更新：${appliedSummary}`);
        setTimeout(() => setDirectUpdateToast(null), 4500);
      }
    } catch (err: any) {
      console.error(err);
      if (isSummaryModeActive) {
        setRuntimeSummaryStatus('error');
        setRuntimeSummaryError(err.message || '模型理解前文摘要时发生异常');
      }
      setMessages(prev => [...prev, { role: 'assistant', content: `抱歉，出现了一个错误：${err.message || "网络请求失败，请检查连接。"}` }]);
    } finally {
      setIsLoading(false);
      setLoadingStatusText('AI 正在深度理解前文并全力推演创作中，请稍候...');
    }
  };

  useEffect(() => {
    if (isOpen && pendingPrompt && book) {
      const promptToSend = pendingPrompt;
      if (onClearPendingPrompt) {
        onClearPendingPrompt();
      }
      handleSend(promptToSend, true);
    }
  }, [isOpen, pendingPrompt]);

  // Compute active model info for display
  const activeModelId = localStorage.getItem('novelist_active_model_id') || 'gemini-3.5-flash';
  const savedCustomModels = localStorage.getItem('novelist_custom_models');
  let customModelsList: any[] = [];
  if (savedCustomModels) {
    try { customModelsList = JSON.parse(savedCustomModels); } catch (e) {}
  }
  const displayModel = customModelsList.find((m: any) => m.id === activeModelId) || {
    id: 'gemini-3.5-flash',
    name: 'Gemini 3.5 Flash'
  };

  const effectiveStatus: StorySummaryStatus = runtimeSummaryStatus || summaryEvaluation.status;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[80] w-screen h-screen bg-slate-100 flex flex-col overflow-hidden select-text font-sans"
        >
          {/* Top Header Bar */}
          <header className="h-16 px-4 md:px-6 bg-white border-b border-gray-200 flex items-center justify-between shrink-0 shadow-xs z-10">
            {/* Left: AI Logo + Status Annotation */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 to-indigo-500 flex items-center justify-center shadow-md shadow-indigo-200 text-white shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-gray-900 text-sm md:text-base tracking-tight">AI 创作助手</span>
                  
                  {/* 前文摘要机制 / 全书机制 切换按钮 */}
                  <div className="flex items-center gap-1.5">
                    {contextMechanism === 'summary' ? (
                      <button
                        onClick={handleToggleMechanism}
                        className={cn(
                          "flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer select-none active:scale-95 shadow-2xs group",
                          effectiveStatus === 'normal' && "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100/90",
                          effectiveStatus === 'missing' && "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100/90",
                          effectiveStatus === 'error' && "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100/90"
                        )}
                        title="当前为「前文摘要机制」（基于自动化前文摘要的高速低功耗机制）。点击直接切换为「全书机制」（模型可查阅和编辑全书所有宪章大纲正文内容）"
                      >
                        {effectiveStatus === 'normal' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                        {effectiveStatus === 'missing' && <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                        {effectiveStatus === 'error' && <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />}
                        <span>
                          前文摘要机制：{effectiveStatus === 'normal' ? '正常' : (effectiveStatus === 'missing' ? '缺失' : '错误')}
                        </span>
                        <span className="text-[10px] font-medium opacity-70 underline ml-0.5 group-hover:opacity-100">
                          (点击切换为全书机制)
                        </span>
                      </button>
                    ) : (
                      <button
                        onClick={handleToggleMechanism}
                        className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border border-indigo-300 bg-gradient-to-r from-indigo-50 via-purple-50 to-indigo-100/80 text-indigo-800 hover:from-indigo-100 hover:to-purple-100 shadow-2xs transition-all cursor-pointer select-none active:scale-95 ring-2 ring-indigo-300/40 group"
                        title="当前已切换为「全书机制」：模型可以查阅和编辑全书（宪章大纲正文所有内容）。点击切换回「前文摘要机制」"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span>全书机制：全权查阅与编辑</span>
                        <span className="text-[10px] font-medium text-indigo-600/80 underline ml-0.5 group-hover:text-indigo-900">
                          (点击切回前文摘要)
                        </span>
                      </button>
                    )}

                    {/* 详情与核验 */}
                    <button
                      onClick={() => {
                        setSummaryPreviewText(generateStorySummaryText(book));
                        setShowSummaryDetailsModal(true);
                      }}
                      className="p-1 hover:bg-gray-100 rounded-full text-gray-400 hover:text-gray-600 transition-colors cursor-pointer border-0 bg-transparent"
                      title="点击查看前文摘要机制覆盖状态与发送给模型的文件内容"
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="text-[11px] text-gray-400 mt-0.5 flex items-center gap-2">
                  <span className="font-medium text-gray-600">《{book?.title || '未命名书籍'}》</span>
                  <span>·</span>
                  <span>第 {currentIndex + 1} 章 ({book?.chapters?.[currentIndex]?.title || '当前章节'})</span>
                </div>
              </div>
            </div>

            {/* Right: Active Model + Exit Button */}
            <div className="flex items-center gap-2.5">
              <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-gray-200 rounded-xl text-xs text-gray-600 font-medium">
                <Cpu className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <span className="truncate max-w-[140px]">{displayModel.name || displayModel.modelName || 'Gemini 3.5 Flash'}</span>
              </div>

              {/* 退出按钮 */}
              <button 
                onClick={onClose} 
                className="flex items-center gap-1.5 px-4 py-2 bg-gray-100 hover:bg-rose-50 text-gray-700 hover:text-rose-600 border border-gray-200 hover:border-rose-200 rounded-xl text-xs font-bold transition-all active:scale-95 shadow-xs cursor-pointer select-none"
                title="退出全屏 AI 创作助手 (按 Esc 键亦可退出)"
              >
                <LogOut className="w-4 h-4" />
                <span>退出</span>
              </button>
            </div>
          </header>

          {/* Main Conversation Area */}
          <main className="flex-1 overflow-y-auto p-4 md:p-6 bg-slate-50/60 relative">
            <div className="max-w-4xl mx-auto w-full space-y-4">
              {/* Welcome Card */}
              <div className="flex flex-col items-start mb-2">
                <div className="bg-white rounded-3xl p-5 text-sm text-gray-800 shadow-sm border border-gray-200/80 max-w-[90%] md:max-w-[80%] leading-relaxed">
                  <div className="flex items-center gap-2 mb-2 font-bold text-gray-900">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    <span>你好！我是你的全屏网络小说 AI 写作助手</span>
                  </div>
                  <p className="text-gray-600 text-xs leading-relaxed">
                    已为您加载书籍全部核心设定与前文剧情感知。您可以直接与我对话，或使用下方的一键指令快速创作：
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3 text-xs text-gray-600">
                    <div className="p-2 bg-slate-50 rounded-xl border border-gray-100 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-indigo-500"></span>
                      <span>高速低功耗正文续写与场景扩写</span>
                    </div>
                    <div className="p-2 bg-slate-50 rounded-xl border border-gray-100 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      <span>根据核心宪章扩展优化章节大纲</span>
                    </div>
                    <div className="p-2 bg-slate-50 rounded-xl border border-gray-100 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                      <span>纠察前文逻辑漏洞与设定冲突</span>
                    </div>
                    <div className="p-2 bg-slate-50 rounded-xl border border-gray-100 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-purple-500"></span>
                      <span>推演后续剧情高潮与伏笔回收</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-1.5 px-2">
                  <button
                    onClick={() => {
                      const welcomeText = "你好！我是你的全屏网络小说 AI 写作助手。我可以帮你续写正文、优化大纲、丰富人设、纠察逻辑冲突。";
                      navigator.clipboard.writeText(welcomeText);
                      setCopiedIndex(-1);
                      setTimeout(() => setCopiedIndex(null), 2000);
                    }}
                    className="text-[11px] text-gray-400 hover:text-indigo-600 flex items-center gap-1 transition-colors cursor-pointer border-0 bg-transparent py-0.5 px-1.5 rounded-lg hover:bg-slate-200/60"
                    title="复制提示内容"
                  >
                    {copiedIndex === -1 ? (
                      <span className="text-emerald-600 font-medium flex items-center gap-1"><CheckCircle2 className="w-3 h-3" />已复制!</span>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-gray-400" />
                        <span>复制</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Message List */}
              {messages.map((msg, i) => (
                <div key={i} className={cn("flex flex-col mb-2", msg.role === 'user' ? "items-end" : "items-start")}>
                  <div className={cn(
                    "max-w-[90%] md:max-w-[80%] rounded-3xl p-4 md:p-5 text-sm whitespace-pre-wrap leading-relaxed shadow-sm font-sans",
                    msg.role === 'user' 
                      ? "bg-indigo-600 text-white rounded-br-md" 
                      : "bg-white text-gray-800 border border-gray-200/80 rounded-bl-md"
                  )}>
                    {msg.content || ""}

                    {/* 🔥 全书直接编辑生效标识徽章（替代原先必须点击特殊字符间接应用的流程） */}
                    {msg.appliedSummary && (
                      <div className="mt-3 pt-2.5 border-t border-gray-100 flex items-center gap-2 text-xs font-semibold text-emerald-800 bg-emerald-50/90 border border-emerald-200/90 px-3 py-2 rounded-2xl shadow-2xs">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>全书已直接更新生效：{msg.appliedSummary}</span>
                      </div>
                    )}
                  </div>
                  {msg.role === 'assistant' && msg.content && (
                    <div className="flex items-center gap-2 mt-1.5 px-2">
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(msg.content);
                          setCopiedIndex(i);
                          setTimeout(() => setCopiedIndex(null), 2000);
                        }}
                        className="text-[11px] text-gray-400 hover:text-indigo-600 flex items-center gap-1 transition-colors cursor-pointer border-0 bg-transparent py-0.5 px-1.5 rounded-lg hover:bg-slate-200/60"
                        title="复制回复内容"
                      >
                        {copiedIndex === i ? (
                          <span className="text-emerald-600 font-medium flex items-center gap-1"><CheckCircle2 className="w-3 h-3" />已复制!</span>
                        ) : (
                          <>
                            <Copy className="w-3 h-3 text-gray-400" />
                            <span>复制</span>
                          </>
                        )}
                      </button>

                      {/* 紧接着上文继续输出（防止长篇回复达到上限断开） */}
                      {i === messages.length - 1 && !isLoading && (
                        <button
                          onClick={() => handleSend("请紧接着你上一句没有写完的地方继续往下写，紧密衔接，不要重复前面的内容。")}
                          className="text-[11px] text-gray-500 hover:text-indigo-600 flex items-center gap-1 transition-colors cursor-pointer border-0 bg-transparent py-0.5 px-2 rounded-lg hover:bg-slate-200/60"
                          title="紧接着上文继续往下输出，防止长篇内容断开"
                        >
                          <Sparkles className="w-3 h-3 text-indigo-500" />
                          <span>接着输出</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {/* 全书直接编辑生效浮动提示 */}
              {directUpdateToast && (
                <motion.div 
                  initial={{ opacity: 0, y: 10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.96 }}
                  className="bg-emerald-600 text-white text-xs font-bold px-4 py-2.5 rounded-2xl shadow-lg flex items-center gap-2 max-w-md mx-auto sticky bottom-2 z-20"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{directUpdateToast}</span>
                </motion.div>
              )}

              {/* Loading Indicator */}
              {isLoading && (
                <div className="flex justify-start">
                  <div className="bg-white shadow-sm border border-gray-200/80 rounded-2xl px-5 py-3.5 flex items-center gap-2.5 text-xs text-gray-500 font-medium">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                    <span>{loadingStatusText || 'AI 正在深度理解前文并全力推演创作中，请稍候...'}</span>
                  </div>
                </div>
              )}
            </div>
          </main>

          {/* Bottom Floating Control Bar */}
          <footer className="p-4 md:p-5 bg-white border-t border-gray-200 shrink-0 shadow-lg">
            <div className="max-w-4xl mx-auto w-full flex flex-col gap-2.5">
              {/* Quick Action Prompt Chips */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs">
                <button
                  onClick={() => handleSend(`请结合前文剧情与本章大纲，为第${currentIndex + 1}章续写正文，字数约2000字，行文流畅生动。`)}
                  disabled={isLoading}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 text-gray-700 rounded-xl transition-colors shrink-0 cursor-pointer border border-gray-200/60 active:scale-95 disabled:opacity-50"
                >
                  ✍️ 续写本章正文
                </button>
                <button
                  onClick={() => handleSend(`请分析当前第${currentIndex + 1}章的大纲与正文，提供3条具体的剧情深化与文笔润色建议。`)}
                  disabled={isLoading}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 text-gray-700 rounded-xl transition-colors shrink-0 cursor-pointer border border-gray-200/60 active:scale-95 disabled:opacity-50"
                >
                  ✨ 润色与剧情深化
                </button>
                <button
                  onClick={() => handleSend(`请帮我检查当前书籍的前后文是否存在逻辑矛盾、时间线冲突或角色性格崩坏的问题。`)}
                  disabled={isLoading}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 text-gray-700 rounded-xl transition-colors shrink-0 cursor-pointer border border-gray-200/60 active:scale-95 disabled:opacity-50"
                >
                  🔍 纠察前后文矛盾
                </button>
                <button
                  onClick={() => handleSend(`请基于核心宪章与全书大纲，为后续章节构思三个令人期待的剧情高潮转折点。`)}
                  disabled={isLoading}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 text-gray-700 rounded-xl transition-colors shrink-0 cursor-pointer border border-gray-200/60 active:scale-95 disabled:opacity-50"
                >
                  💡 构思高潮转折
                </button>
              </div>

              {/* Main Input Row */}
              <div className="flex gap-2 items-center">
                {/* “续” 按钮 */}
                <button
                  onMouseDown={startXuPress}
                  onMouseUp={endXuPress}
                  onMouseLeave={endXuPress}
                  onTouchStart={startXuPress}
                  onTouchEnd={endXuPress}
                  onClick={handleXuClick}
                  disabled={isLoading}
                  title="点击生成并发送续写指令；长按编辑续写模板设定"
                  className="w-11 h-11 flex items-center justify-center bg-indigo-600 text-white text-sm font-bold rounded-2xl hover:bg-indigo-700 disabled:opacity-50 shadow-md transition-transform active:scale-95 select-none cursor-pointer shrink-0 border-0 text-center"
                >
                  续
                </button>
                
                <input
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSend()}
                  placeholder="输入写作指令、情节需求或剧情构思..."
                  className="flex-1 bg-slate-50 border border-gray-200 rounded-2xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 focus:bg-white outline-none transition-all h-[44px]"
                />

                {/* 发送按钮 */}
                <button 
                  onMouseDown={startPress}
                  onMouseUp={endPress}
                  onMouseLeave={endPress}
                  onTouchStart={startPress}
                  onTouchEnd={endPress}
                  onClick={handleButtonClick}
                  disabled={isLoading}
                  title="点击发送消息；长按清空聊天历史记录"
                  className="w-11 h-11 bg-indigo-600 text-white rounded-2xl hover:bg-indigo-700 disabled:opacity-50 shadow-md transition-transform active:scale-95 select-none shrink-0 flex items-center justify-center border-0 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>

              {/* Help tip footer */}
              <div className="text-[11px] text-gray-400 px-1 flex justify-between items-center">
                <span className="text-indigo-600 font-medium">💡 提示：长按「续」配置续写要求与风格锚点 · 回车键发送</span>
                <span>长按「发送」清空历史 · 按 Esc 退出全屏</span>
              </div>
            </div>
          </footer>

          {/* 续 提示词编辑弹窗 */}
          <AnimatePresence>
            {showXuEditModal && (
              <div className="fixed inset-0 bg-black/60 backdrop-blur-[2px] z-[90] flex items-center justify-center p-4">
                <motion.div
                  initial={{ scale: 0.95, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.95, opacity: 0 }}
                  onClick={e => e.stopPropagation()}
                  className="bg-white w-full max-w-lg rounded-3xl shadow-2xl p-6 flex flex-col gap-4 border border-gray-100"
                >
                  <div className="flex justify-between items-center border-b pb-3">
                    <div className="flex items-center gap-2 text-indigo-600 font-bold text-base">
                      <Settings className="w-5 h-5" />
                      <span>配置“续”写模板与风格锚点</span>
                    </div>
                    <button 
                      onClick={() => setShowXuEditModal(false)}
                      className="p-1.5 hover:bg-gray-100 rounded-full transition-colors border-0 bg-transparent cursor-pointer"
                    >
                      <X className="w-5 h-5 text-gray-400" />
                    </button>
                  </div>

                  <div className="flex flex-col gap-3.5">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-gray-700 flex justify-between items-center">
                        <span>基本内容模板</span>
                        <span className="text-[10px] text-gray-400 font-normal">支持第 X 章动态代换</span>
                      </label>
                      <textarea
                        value={xuBaseContent}
                        onChange={e => {
                          setXuBaseContent(e.target.value);
                          if (book?.id) {
                            safeLocalStorageSet(`xu_base_content_${book.id}`, e.target.value);
                          }
                        }}
                        placeholder={`生成第${(book?.chapters?.length || 0) + 1}章，要求：[在此输入具体情节要求]`}
                        className="w-full h-24 bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 placeholder-gray-400 resize-none font-sans leading-relaxed"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-gray-700 flex justify-between items-center">
                        <span>后续剧情风格锚点</span>
                        <span className="text-[10px] text-indigo-600 font-medium underline cursor-pointer" onClick={() => {
                          if (book?.styleAnchor) {
                            setXuStyleAnchor(book.styleAnchor);
                            if (book.id) safeLocalStorageSet(`xu_style_anchor_${book.id}`, book.styleAnchor);
                          }
                        }}>导入本设文风</span>
                      </label>
                      <textarea
                        value={xuStyleAnchor}
                        onChange={e => {
                          setXuStyleAnchor(e.target.value);
                          if (book?.id) {
                            safeLocalStorageSet(`xu_style_anchor_${book.id}`, e.target.value);
                          }
                        }}
                        placeholder={`例如：以爽快、紧凑的白爽行文风格为主，多用细节神态和心理刻画，少废话...`}
                        className="w-full h-24 bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 placeholder-gray-400 resize-none font-sans leading-relaxed"
                      />
                    </div>
                  </div>

                  <div className="flex gap-2.5 border-t pt-4 mt-1">
                    <button
                      onClick={() => {
                        const defaultBase = `生成第x章，要求：延续已有的小说正文风格生成后续内容，要让人觉得有意思，想要一直追读。风格要求：轻松休闲，可以适当增加搞笑无厘头无节操猎奇逆天等文风属性，注意是适当，不是每一章都必须包含搞笑无厘头无节操猎奇逆天的文风属性。节奏要求：不要水文，不要赘述前文已有剧情。字数要求：每一章两千字左右。`;
                        const defaultStyle = `男主回归镇妖部（妖）总部，发现自己的小弟已经沉迷网络，嘴馋的沉迷商城，闲不住爱八卦的沉迷聊天，他不禁笑道，果然，有网瘾不是他的问题。然后他看了一眼自己的通讯符，发现司天监的人又跟自己发送了信息，提议说将商城中的稀世物品中增设通讯符这个物品。看到这男主卧槽了一声，男主才发现自己忘了这茬，于是回复好的，然后立马在商城的稀世物品类别中上架了通讯符。随后男主坐在桌子旁边，跟自己的员工一起沉迷网络，不同于其他人，他不仅是在聊天，还是在思考如何将地球那一套完整的网络娱乐与办公软件搬运到通讯符上，比如给通讯符增加拍照和录视频功能，那么短视频平台就快了，除此之外，还有游戏！音乐！小说！男主看着眼前的通讯符，脑中的无数想法喷涌而出！改！只要这通讯符改造好了，那它没必要回归地球了！男主立马唤出魂车终端，说明了自己的想法，结果高达十法尘的升级费用劝退了男主，男主不死心，转而询问低成本的方法，魂车给出了蜂窝网络信息传输站台（在全世界布满传输站台，解决通讯符的大数据传输问题）的制造方法和维持网络传输的操作方法（站台需要有稳定的法力供给，可以是天材地宝也可以修士输入法力，目前最合适的是修士输入法力），以及升级版的通讯符制造方法，男主瞬间明悟！他之前都是在干嘛！直接买产品！明明可以直接拿到制造说明书的他，却在直接买产品！虽然肉疼之前的沙币行为，但男主还是接受了魂车的给出的通讯费和网络传输站台的制造方法，这么一琢磨，要基建传输站台和升级版通讯符还得回京城一趟…\n卧槽，又得两头跑，男主晕了。`;
                        setXuBaseContent(defaultBase);
                        setXuStyleAnchor(defaultStyle);
                        if (book?.id) {
                          safeLocalStorageSet(`xu_base_content_${book.id}`, defaultBase);
                          safeLocalStorageSet(`xu_style_anchor_${book.id}`, defaultStyle);
                        }
                      }}
                      className="flex-1 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl text-xs transition-colors cursor-pointer border-0"
                    >
                      恢复默认模板
                    </button>
                    <button
                      onClick={() => setShowXuEditModal(false)}
                      className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition-shadow shadow-md shadow-indigo-100 cursor-pointer border-0"
                    >
                      保存配置
                    </button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          {/* 前文摘要机制覆盖状态与文件核验详情弹窗 */}
          <AnimatePresence>
            {showSummaryDetailsModal && (
              <div className="fixed inset-0 bg-black/60 backdrop-blur-[2px] z-[95] flex items-center justify-center p-4">
                <motion.div
                  initial={{ scale: 0.95, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.95, opacity: 0 }}
                  onClick={e => e.stopPropagation()}
                  className="bg-white w-full max-w-2xl max-h-[85vh] rounded-3xl shadow-2xl p-6 flex flex-col gap-4 border border-gray-100 overflow-hidden"
                >
                  {/* Modal Header */}
                  <div className="flex justify-between items-center border-b pb-3">
                    <div className="flex items-center gap-2">
                      <div className={cn(
                        "w-8 h-8 rounded-xl flex items-center justify-center shrink-0",
                        contextMechanism === 'full_book'
                          ? "bg-indigo-100 text-indigo-700"
                          : effectiveStatus === 'normal'
                          ? "bg-emerald-100 text-emerald-700"
                          : effectiveStatus === 'missing'
                          ? "bg-amber-100 text-amber-800"
                          : "bg-rose-100 text-rose-700"
                      )}>
                        {contextMechanism === 'full_book' ? (
                          <BookOpen className="w-5 h-5 text-indigo-600" />
                        ) : (
                          <>
                            {effectiveStatus === 'normal' && <CheckCircle2 className="w-5 h-5" />}
                            {effectiveStatus === 'missing' && <AlertTriangle className="w-5 h-5" />}
                            {effectiveStatus === 'error' && <AlertCircle className="w-5 h-5" />}
                          </>
                        )}
                      </div>
                      <div>
                        <h3 className="font-extrabold text-gray-900 text-sm md:text-base">
                          {contextMechanism === 'full_book' ? (
                            <span className="text-indigo-700">当前已激活：全书机制（全权查阅与编辑）</span>
                          ) : (
                            <>
                              前文摘要机制状态：
                              <span className={cn(
                                effectiveStatus === 'normal' && "text-emerald-600",
                                effectiveStatus === 'missing' && "text-amber-600",
                                effectiveStatus === 'error' && "text-rose-600"
                              )}>
                                {effectiveStatus === 'normal' ? '正常' : (effectiveStatus === 'missing' ? '缺失' : '错误')}
                              </span>
                            </>
                          )}
                        </h3>
                        <p className="text-[11px] text-gray-400">
                          {contextMechanism === 'full_book'
                            ? '全书机制已开启：模型可查阅和编辑全书（核心宪章设定、全书大纲、分卷卷纲、分段段纲、单章章纲与全部正文）'
                            : '程序化提取：宪章设定 + 卷纲 + 未被卷纲覆盖的段纲 + 未被覆盖的章纲 + 最后一章达标正文（≥1000字）'}
                        </p>
                      </div>
                    </div>
                    <button 
                      onClick={() => setShowSummaryDetailsModal(false)}
                      className="p-1.5 hover:bg-gray-100 rounded-full transition-colors border-0 bg-transparent cursor-pointer"
                    >
                      <X className="w-5 h-5 text-gray-400" />
                    </button>
                  </div>

                  {/* 机制切换选择器 */}
                  <div className="flex items-center gap-2 p-1.5 bg-slate-100 rounded-2xl shrink-0">
                    <button
                      onClick={() => {
                        setContextMechanism('summary');
                        safeLocalStorageSet('novelist_chat_context_mechanism', 'summary');
                      }}
                      className={cn(
                        "flex-1 py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 border-0 select-none",
                        contextMechanism === 'summary'
                          ? "bg-white text-emerald-700 shadow-sm"
                          : "text-gray-500 hover:text-gray-800 bg-transparent"
                      )}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>前文摘要机制 (高速低功耗)</span>
                    </button>
                    <button
                      onClick={() => {
                        setContextMechanism('full_book');
                        safeLocalStorageSet('novelist_chat_context_mechanism', 'full_book');
                      }}
                      className={cn(
                        "flex-1 py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 border-0 select-none",
                        contextMechanism === 'full_book'
                          ? "bg-white text-indigo-700 shadow-sm"
                          : "text-gray-500 hover:text-gray-800 bg-transparent"
                      )}
                    >
                      <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
                      <span>全书机制 (查阅与编辑全书)</span>
                    </button>
                  </div>

                  {/* Status explanation */}
                  <div className="space-y-2">
                    <div className={cn(
                      "p-3.5 rounded-2xl text-xs leading-relaxed border flex items-start gap-2.5",
                      effectiveStatus === 'normal' && "bg-emerald-50/80 border-emerald-200 text-emerald-900",
                      effectiveStatus === 'missing' && "bg-amber-50/80 border-amber-200 text-amber-900",
                      effectiveStatus === 'error' && "bg-rose-50/80 border-rose-200 text-rose-900"
                    )}>
                      <Info className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold mb-1">
                          {effectiveStatus === 'normal' && '状态：正常（全章节剧情已完整覆盖）'}
                          {effectiveStatus === 'missing' && '状态：缺失（程序化自动判定）'}
                          {effectiveStatus === 'error' && '状态：错误（模型解析或前文摘要提取异常）'}
                        </p>
                        <p>
                          {effectiveStatus === 'normal' && '程序自动化提取前文摘要文件发给模型，模型阅读后确认前文所有章节的剧情已覆盖，已启用「前文摘要了解前文」的高速低功耗高质续写机制。'}
                          {effectiveStatus === 'missing' && `${summaryEvaluation.reason}。由于前文未被完整覆盖，系统已自动禁用前文摘要模式，切换为原本的「阅读全书理解前文剧情」作为兜底机制。`}
                          {effectiveStatus === 'error' && `前文摘要机制出现异常（${runtimeSummaryError || '模型读取或解析前文摘要失败'}），系统已自动切换为「阅读全书理解前文剧情」作为兜底机制。`}
                        </p>
                      </div>
                    </div>

                    {/* Coverage Breakdown */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                      <div className="p-2.5 bg-slate-50 border border-gray-200/80 rounded-xl">
                        <span className="text-gray-400 block text-[10px]">总纲覆盖</span>
                        <span className="font-bold text-gray-800">{summaryEvaluation.coveredByGrandCount || 0} 纲 ({(summaryEvaluation.coveredByGrandCount || 0) * 1620} 章)</span>
                      </div>
                      <div className="p-2.5 bg-slate-50 border border-gray-200/80 rounded-xl">
                        <span className="text-gray-400 block text-[10px]">大纲覆盖</span>
                        <span className="font-bold text-gray-800">{summaryEvaluation.coveredByMacroCount || 0} 纲 ({(summaryEvaluation.coveredByMacroCount || 0) * 540} 章)</span>
                      </div>
                      <div className="p-2.5 bg-slate-50 border border-gray-200/80 rounded-xl">
                        <span className="text-gray-400 block text-[10px]">卷纲覆盖</span>
                        <span className="font-bold text-gray-800">{summaryEvaluation.coveredByVolumeCount} 卷 ({summaryEvaluation.coveredByVolumeCount * 90} 章)</span>
                      </div>
                      <div className="p-2.5 bg-slate-50 border border-gray-200/80 rounded-xl">
                        <span className="text-gray-400 block text-[10px]">独立段纲覆盖</span>
                        <span className="font-bold text-gray-800">{summaryEvaluation.coveredBySegmentCount} 段 ({summaryEvaluation.coveredBySegmentCount * 15} 章)</span>
                      </div>
                      <div className="p-2.5 bg-slate-50 border border-gray-200/80 rounded-xl">
                        <span className="text-gray-400 block text-[10px]">独立单章章纲</span>
                        <span className="font-bold text-gray-800">{summaryEvaluation.coveredByChapterCount} 章</span>
                      </div>
                      <div className="p-2.5 bg-slate-50 border border-gray-200/80 rounded-xl">
                        <span className="text-gray-400 block text-[10px]">最后一章达标正文</span>
                        <span className="font-bold text-gray-800 truncate block" title={summaryEvaluation.lastQualifiedChapterInfo}>{summaryEvaluation.lastQualifiedChapterInfo}</span>
                      </div>
                    </div>
                  </div>

                  {/* Summary File Viewer & Consistency Guarantee */}
                  <div className="flex-1 min-h-[160px] flex flex-col gap-1.5 overflow-hidden">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-indigo-600" />
                        <span>发给模型的前文摘要文件（与导出按钮完全一致）：</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(summaryPreviewText || generateStorySummaryText(book));
                            setSummaryCopied(true);
                            setTimeout(() => setSummaryCopied(false), 2000);
                          }}
                          className="text-[11px] text-indigo-600 hover:text-indigo-700 flex items-center gap-1 px-2 py-1 bg-indigo-50 rounded-lg font-medium cursor-pointer border-0"
                        >
                          {summaryCopied ? (
                            <span className="text-emerald-600 flex items-center gap-1"><CheckCircle2 className="w-3 h-3" />已复制内容</span>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>复制全文</span>
                            </>
                          )}
                        </button>
                        <button
                          onClick={() => {
                            const text = summaryPreviewText || generateStorySummaryText(book);
                            const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
                            const url = URL.createObjectURL(blob);
                            const link = document.createElement('a');
                            link.href = url;
                            link.download = `前文摘要与核心骨架_${book?.title || '作品'}_${new Date().toISOString().slice(0,10)}.txt`;
                            document.body.appendChild(link);
                            link.click();
                            document.body.removeChild(link);
                            URL.revokeObjectURL(url);
                          }}
                          className="text-[11px] text-gray-600 hover:text-gray-900 flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded-lg font-medium cursor-pointer border-0"
                        >
                          <Download className="w-3 h-3" />
                          <span>下载txt</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 bg-slate-900 text-slate-100 p-3.5 rounded-2xl text-xs font-mono overflow-y-auto whitespace-pre-wrap leading-relaxed border border-slate-800 max-h-[220px]">
                      {summaryPreviewText || generateStorySummaryText(book)}
                    </div>
                    <p className="text-[10px] text-gray-400 text-right">
                      🛡️ 核验保障：AI 对话与主界面「导出」按钮均统一调用同一个核心提取程序，内容 100% 绝对一致。
                    </p>
                  </div>

                  {/* Footer Close */}
                  <div className="border-t pt-3 flex justify-end">
                    <button
                      onClick={() => setShowSummaryDetailsModal(false)}
                      className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition-shadow shadow-md shadow-indigo-100 cursor-pointer border-0"
                    >
                      我知道了
                    </button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// 统一计算书籍在本日内的实际码字增量（与大纲等各维度内展示的本日码字数据完全一致）
export function getBookTodayWrittenWords(book: Book | null | undefined): number {
  if (!book) return 0;
  const todayStr = new Date().toLocaleDateString('zh-CN').replace(/\//g, '-');
  const currentTotal = (book.chapters || []).reduce((sum, ch) => sum + (ch.content ? ch.content.length : 0), 0);
  const baseKey = `book_base_length_${book.id}_${todayStr}`;
  const progressKey = `book_progress_written_${book.id}_${todayStr}`;

  const savedBase = localStorage.getItem(baseKey);
  if (savedBase === null) {
    safeLocalStorageSet(baseKey, currentTotal.toString());
    safeLocalStorageSet(progressKey, "0");
    return 0;
  }

  const baseVal = parseInt(savedBase, 10);
  const savedProgress = localStorage.getItem(progressKey);
  let currentProgress = savedProgress ? parseInt(savedProgress, 10) : 0;

  const diff = currentTotal - baseVal;
  if (diff > currentProgress) {
    currentProgress = diff;
    safeLocalStorageSet(progressKey, currentProgress.toString());
  }

  return Math.max(0, currentProgress);
}

function Bookshelf() {
  const [books, setBooks] = useState<Book[]>([]);
  const navigate = useNavigate();

  // AI Custom and Switching Models Configuration
  const [activeModelId, setActiveModelId] = useState(() => {
    return localStorage.getItem('novelist_active_model_id') || 'gemini-3.5-flash';
  });

  const [customModels, setCustomModels] = useState<any[]>(() => {
    const saved = localStorage.getItem('novelist_custom_models');
    let parsedModels: any[] = [];
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) parsedModels = parsed;
      } catch (e) {}
    }
    // 仅在首次无本地存储时初始化默认模型
    if (!saved || parsedModels.length === 0) {
      parsedModels = [
        {
          id: 'gemini-3.5-flash',
          name: '系统内置 Gemini 3.5 Flash',
          provider: 'gemini',
          modelName: 'gemini-3.5-flash',
          apiKey: '',
          remainingTokens: 20,
        },
        {
          id: 'deepseek-v4-flash',
          name: 'DeepSeek v4 Flash (常备)',
          provider: 'deepseek',
          modelName: 'deepseek-v4-flash',
          apiKey: 'sk-54d86caf02994562a6ac7dff6d14babd',
          baseUrl: 'https://api.deepseek.com',
          remainingTokens: 100000000,
        }
      ];
    }
    return parsedModels;
  });

  useEffect(() => {
    safeLocalStorageSet('novelist_active_model_id', activeModelId);
  }, [activeModelId]);

  useEffect(() => {
    safeLocalStorageSet('novelist_custom_models', JSON.stringify(customModels));
  }, [customModels]);

  const [showModelModal, setShowModelModal] = useState(false);
  const [modelSuccessMsg, setModelSuccessMsg] = useState<string | null>(null);
  const [modelErrorMsg, setModelErrorMsg] = useState<string | null>(null);

  const handleDeleteModel = (modelId: string, modelName: string) => {
    let nextFallbackId = 'gemini-3.5-flash';
    setCustomModels(prev => {
      const updated = prev.filter(x => x.id !== modelId);
      const finalModels = updated.length > 0 ? updated : [
        {
          id: 'gemini-3.5-flash',
          name: '系统内置 Gemini 3.5 Flash',
          provider: 'gemini',
          modelName: 'gemini-3.5-flash',
          apiKey: '',
          remainingTokens: 20,
        }
      ];
      safeLocalStorageSet('novelist_custom_models', JSON.stringify(finalModels));
      nextFallbackId = finalModels[0].id;
      return finalModels;
    });

    setActiveModelId(currentActiveId => {
      if (currentActiveId === modelId) {
        safeLocalStorageSet('novelist_active_model_id', nextFallbackId);
        return nextFallbackId;
      }
      return currentActiveId;
    });

    setModelSuccessMsg(`已成功删除模型《${modelName}》`);
    setModelErrorMsg(null);
    setTimeout(() => {
      setModelSuccessMsg(null);
    }, 2500);
  };

  const [newModelProvider, setNewModelProvider] = useState<'gemini' | 'openai' | 'deepseek' | 'custom'>('deepseek');
  const [newModelName, setNewModelName] = useState('');
  const [newModelIdentifier, setNewModelIdentifier] = useState('gpt-4o-mini');
  const [newModelApiKey, setNewModelApiKey] = useState('');
  const [newModelBaseUrl, setNewModelBaseUrl] = useState('');
  const [newModelRemainingTokens, setNewModelRemainingTokens] = useState<number>(1000000);
  const [editingModelId, setEditingModelId] = useState<string | null>(null);

  const handleSelectActiveModel = (model: any) => {
    setActiveModelId(model.id);
    safeLocalStorageSet('novelist_active_model_id', model.id);
    setModelSuccessMsg(`已成功切换为使用模型《${model.name}》！`);
    setTimeout(() => {
      setModelSuccessMsg(null);
    }, 2500);
  };

  const startEditModel = (model: any) => {
    setEditingModelId(model.id);
    setNewModelProvider(model.provider || 'deepseek');
    setNewModelName(model.name || '');
    setNewModelIdentifier(model.modelName || '');
    setNewModelApiKey(model.apiKey || '');
    setNewModelBaseUrl(model.baseUrl || '');
    setNewModelRemainingTokens(model.remainingTokens ?? 1000000);
    setModelErrorMsg(null);
    setModelSuccessMsg(`已进入模型《${model.name}》的配置界面，重新编辑后点击「保存修改」即可生效`);
    setTimeout(() => {
      const el = document.getElementById('bookshelf-model-form-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 100);
  };

  const cancelEditModel = () => {
    setEditingModelId(null);
    setNewModelName('');
    setNewModelApiKey('');
    setNewModelBaseUrl('');
    setNewModelRemainingTokens(1000000);
    setModelErrorMsg(null);
  };

  const handleSaveEditedModel = () => {
    if (!editingModelId) return;
    if (!newModelName.trim()) {
      setModelErrorMsg("请输入模型别名！");
      setTimeout(() => setModelErrorMsg(null), 3000);
      return;
    }
    if (!newModelApiKey.trim() && newModelProvider !== 'gemini') {
      setModelErrorMsg("请输入 API Key 秘钥！");
      setTimeout(() => setModelErrorMsg(null), 3000);
      return;
    }
    if (newModelApiKey.trim() && /[^\x00-\x7F]/.test(newModelApiKey.trim())) {
      setModelErrorMsg("⚠️ API Key 包含中文或非法字符，请填入纯英文/数字格式密钥！");
      setTimeout(() => setModelErrorMsg(null), 4000);
      return;
    }

    const savedName = newModelName.trim();
    setCustomModels(prev => {
      const updated = prev.map(m => {
        if (m.id === editingModelId) {
          return {
            ...m,
            name: savedName,
            provider: newModelProvider,
            modelName: newModelIdentifier.trim(),
            apiKey: newModelApiKey.trim(),
            baseUrl: newModelBaseUrl.trim() || undefined,
            remainingTokens: newModelRemainingTokens || m.remainingTokens || 1000000
          };
        }
        return m;
      });
      safeLocalStorageSet('novelist_custom_models', JSON.stringify(updated));
      return updated;
    });

    setEditingModelId(null);
    setNewModelName('');
    setNewModelApiKey('');
    setNewModelBaseUrl('');
    setNewModelRemainingTokens(1000000);
    setModelErrorMsg(null);
    setModelSuccessMsg(`已成功保存对模型《${savedName}》的修改！`);
    setTimeout(() => setModelSuccessMsg(null), 3000);
  };

  const handleAddModel = () => {
    if (!newModelName.trim()) {
      setModelErrorMsg("请输入模型别名！");
      setTimeout(() => setModelErrorMsg(null), 3000);
      return;
    }
    if (!newModelApiKey.trim()) {
      setModelErrorMsg("请输入 API Key 秘钥！");
      setTimeout(() => setModelErrorMsg(null), 3000);
      return;
    }
    if (/[^\x00-\x7F]/.test(newModelApiKey.trim())) {
      setModelErrorMsg("⚠️ API Key 包含中文或非法字符，请填入纯英文/数字格式密钥！");
      setTimeout(() => setModelErrorMsg(null), 4000);
      return;
    }

    const modelId = `custom_${Date.now()}`;
    const newModel = {
      id: modelId,
      name: newModelName.trim(),
      provider: newModelProvider,
      modelName: newModelIdentifier.trim(),
      apiKey: newModelApiKey.trim(),
      baseUrl: newModelBaseUrl.trim() || undefined,
      remainingTokens: newModelRemainingTokens || 1000000
    };

    setCustomModels(prev => {
      const updated = [...prev, newModel];
      safeLocalStorageSet('novelist_custom_models', JSON.stringify(updated));
      return updated;
    });
    setActiveModelId(modelId);
    safeLocalStorageSet('novelist_active_model_id', modelId);
    
    // Clear fields
    setNewModelName('');
    setNewModelApiKey('');
    setNewModelBaseUrl('');
    setNewModelRemainingTokens(1000000);
    setModelErrorMsg(null);
    setModelSuccessMsg(`已成功添加模型《${newModel.name}》，并已自动切换为当前激活模型！`);
    setTimeout(() => setModelSuccessMsg(null), 3000);
  };

  // Bookshelf-level undo history
  const [booksHistory, setBooksHistory] = useState<Book[][]>([]);

  const pushToBooksHistory = (currentBooks: Book[]) => {
    try {
      // Create deep clone of current books array to prevent shared reference edits
      const cloned = JSON.parse(JSON.stringify(currentBooks));
      setBooksHistory(prev => {
        const nextHist = [...prev, cloned];
        if (nextHist.length > 30) {
          nextHist.shift(); // keep last 30 states
        }
        return nextHist;
      });
    } catch (e) {
      console.error("Failed to push books state backplane into history", e);
    }
  };

  const triggerBooksUndo = () => {
    if (booksHistory.length === 0) return;
    const prevBooks = booksHistory[booksHistory.length - 1];
    setBooks(prevBooks);
    try {
      saveStoredBooksSync(prevBooks);
    } catch (e) {
      console.warn("Storage update handled during bookshelf Undo:", e);
    }
    setBooksHistory(prev => prev.slice(0, -1));
  };

  // Bookshelf editing modal states
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');

  // 书籍切换位置状态：当前选中的待互换书籍ID与操作提示
  const [swappingBookId, setSwappingBookId] = useState<string | null>(null);
  const [swapToast, setSwapToast] = useState<string | null>(null);

  const handleSwapClick = (e: any, book: Book) => {
    e.stopPropagation();
    e.preventDefault();

    if (!swappingBookId) {
      // 进入书籍切换位置状态
      setSwappingBookId(book.id);
      setSwapToast(`已选定《${book.title}》，请点击目标书籍右侧中间的切换位置按钮完成对调`);
      setTimeout(() => setSwapToast(null), 4000);
      return;
    }

    if (swappingBookId === book.id) {
      // 再次点击同一本书，退出切换位置状态
      setSwappingBookId(null);
      setSwapToast(`已退出位置切换状态`);
      setTimeout(() => setSwapToast(null), 2000);
      return;
    }

    // 在书籍切换位置状态，点击其他书籍的切换位置按钮，两本书在书架的位置就会互换
    const idxA = books.findIndex(b => b.id === swappingBookId);
    const idxB = books.findIndex(b => b.id === book.id);
    if (idxA >= 0 && idxB >= 0) {
      pushToBooksHistory(books); // 保存历史记录，支持书架顶部撤回
      const newBooks = [...books];
      const sourceBook = newBooks[idxA];
      newBooks[idxA] = newBooks[idxB];
      newBooks[idxB] = sourceBook;
      setBooks(newBooks);
      saveStoredBooksSync(newBooks);
      setSwappingBookId(null);
      setSwapToast(`已成功互换《${sourceBook.title}》与《${book.title}》的书架位置！`);
      setTimeout(() => setSwapToast(null), 3000);
      if (navigator.vibrate) {
        navigator.vibrate(50);
      }
    }
  };

  // Trash button deletion hold states
  const [holdingDeleteId, setHoldingDeleteId] = useState<string | null>(null);
  const [deleteProgress, setDeleteProgress] = useState(0);
  const deleteIntervalRef = useRef<any>(null);

  const startDeleteHold = (e: any, bookId: string, title: string) => {
    e.stopPropagation();
    e.preventDefault();
    
    if (deleteIntervalRef.current) {
      clearInterval(deleteIntervalRef.current);
    }
    
    setHoldingDeleteId(bookId);
    setDeleteProgress(0);
    
    const startTime = Date.now();
    const duration = 2000; // 2 seconds
    
    deleteIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(100, (elapsed / duration) * 100);
      setDeleteProgress(progress);
      
      if (progress >= 100) {
         clearInterval(deleteIntervalRef.current);
         deleteIntervalRef.current = null;
         setHoldingDeleteId(null);
         setDeleteProgress(0);
         
         if (navigator.vibrate) {
           navigator.vibrate([100, 50, 100]);
         }
         performDeleteBook(bookId, title, false);
      }
    }, 40);
  };

  const stopDeleteHold = (e: any, bookId: string, title: string, wasClick: boolean) => {
    e.stopPropagation();
    e.preventDefault();
    if (deleteIntervalRef.current) {
      clearInterval(deleteIntervalRef.current);
      deleteIntervalRef.current = null;
    }
    
    const currentProgress = deleteProgress;
    setHoldingDeleteId(null);
    setDeleteProgress(0);

    if (holdingDeleteId === bookId && currentProgress < 15 && wasClick) {
      performDeleteBook(bookId, title, true);
    }
  };

  // Refs for tracking long-press (500ms for Edit)
  const pressTimerRef = useRef<any>(null);
  const isMovedRef = useRef(false);
  const longPressTriggeredRef = useRef(false);

  const [isBookshelfExampleDocOpen, setIsBookshelfExampleDocOpen] = useState(false);
  const [bookshelfDocTab, setBookshelfDocTab] = useState<'txt' | 'json'>('txt');

  useEffect(() => {
    const local = getStoredBooksSync();
    if (local && local.length > 0) {
      setBooks(local);
    }
    loadStoredBooksAsync().then(loaded => {
      if (loaded && loaded.length > 0) {
        setBooks(loaded);
      } else if (!local || local.length === 0) {
        setBooks(MOCK_BOOKS);
        saveStoredBooksSync(MOCK_BOOKS);
      }
    });
  }, []);

  const addNewBook = () => {
    pushToBooksHistory(books); // save action history
    const newBook: Book = {
      id: Date.now().toString(),
      title: '新书籍',
      description: '点击编辑描述',
      constitution: '',
      fullOutline: '',
      fullOutlineAuthorStatement: '',
      characters: [],
      items: [],
      mainPlot: '',
      subPlots: [],
      settingsCards: [],
      styleAnchor: '',
      basePrompt: '你是一个资深网络小说作家。请根据以下小说宪章（设定）和本章大纲，撰写这一章的正文内容。要求文字生动，符合设定，剧情连贯。\n\n小说宪章：\n{constitution}\n\n本章大纲：\n{outline}\n\n请开始创作。',
      continuePrompt: '你是一个网络小说续写大师。请根据小说现有的核心设定（宪章、大纲、主角、物品及前面章节正文内容），在不吃设定、保证人设和战力不崩坏的前提下，构思最新章节的详细单章大纲及后续高分正文，实现流畅、无缝的剧情续写过渡。',
      previousStorySummary: '',
      chapters: [{ id: 'c1', title: '第一章', outline: '', content: '', order: 1 }],
      volumes: [{ id: 'v1', title: '第一卷', outline: '', order: 1 }],
      volumeSegments: [{ id: 'vs1', title: '第1~3章', outline: '', order: 1 }],
      draftOutline: ''
    };
    const updated = [...books, newBook];
    setBooks(updated);
    saveStoredBooksSync(updated);
  };

  const performDeleteBook = (bookId: string, title: string, showConfirm = false) => {
    if (!showConfirm || confirm(`确定要彻底删除小说《${title}》吗？删除后可在书架顶部选择撤回。`)) {
      pushToBooksHistory(books); // save action history
      const updated = books.filter(b => b.id !== bookId);
      setBooks(updated);
      saveStoredBooksSync(updated);
      setEditingBook(null);
    }
  };

  const startPress = (book: Book) => {
    if (swappingBookId) return;
    isMovedRef.current = false;
    longPressTriggeredRef.current = false;
    if (pressTimerRef.current) clearTimeout(pressTimerRef.current);

    // Timer for edit modal (500ms)
    pressTimerRef.current = setTimeout(() => {
      if (isMovedRef.current) return;
      longPressTriggeredRef.current = true;
      setEditingBook(book);
      setEditTitle(book.title);
      setEditDesc(book.description || '');
      if (navigator.vibrate) {
        navigator.vibrate(60);
      }
    }, 500);
  };

  const endPress = (book: Book) => {
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    if (swappingBookId) return;
    if (!longPressTriggeredRef.current && !isMovedRef.current) {
      // Normal short click navigation
      navigate(`/editor/${book.id}`);
    }
  };

  const handleTouchMove = () => {
    isMovedRef.current = true;
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  const saveBookEdits = () => {
    if (!editingBook) return;
    pushToBooksHistory(books); // save action history
    const updated = books.map(b => 
      b.id === editingBook.id 
        ? { ...b, title: editTitle, description: editDesc } 
        : b
    );
    setBooks(updated);
    saveStoredBooksSync(updated);
    setEditingBook(null);
  };

  const deleteBook = (bookId: string, title: string) => {
    performDeleteBook(bookId, title, false);
  };

  const handleFileUpload = (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      
      let importedBook: Book | null = null;

      // 1. Try JSON parsing (tolerant JSON)
      try {
        const parsed = JSON.parse(content);
        if (parsed && typeof parsed === 'object') {
          importedBook = {
            id: 'imp_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
            title: parsed.title || file.name.replace(/\.[^/.]+$/, ""),
            description: parsed.description || '从 JSON 导入的小说项目',
            constitution: parsed.constitution || '',
            fullOutline: parsed.fullOutline || '',
            fullOutlineAuthorStatement: parsed.fullOutlineAuthorStatement || '',
            characters: Array.isArray(parsed.characters) ? parsed.characters : [],
            items: Array.isArray(parsed.items) ? parsed.items : [],
            mainPlot: parsed.mainPlot || '',
            subPlots: Array.isArray(parsed.subPlots) ? parsed.subPlots : [],
            settingsCards: Array.isArray(parsed.settingsCards) ? parsed.settingsCards : [],
            styleAnchor: parsed.styleAnchor || '',
            basePrompt: parsed.basePrompt || '你是一个资深网络小说作家。请根据以下小说宪章（设定）和本章大纲，撰写这一章的正文内容。',
            continuePrompt: parsed.continuePrompt || '你是一个网络小说续写大师...',
            previousStorySummary: parsed.previousStorySummary || '',
            chapters: Array.isArray(parsed.chapters) && parsed.chapters.length > 0
              ? parsed.chapters.map((ch: any, idx: number) => ({
                  id: ch.id || `c_${Date.now()}_${idx}`,
                  title: ch.title || `第${idx + 1}章`,
                  outline: ch.outline || '',
                  content: ch.content || '',
                  order: ch.order || (idx + 1)
                }))
              : [{ id: 'c1', title: '第一章', outline: '', content: '', order: 1 }],
            volumes: Array.isArray(parsed.volumes) ? parsed.volumes : [{ id: 'v1', title: '第一卷', outline: '', order: 1 }],
            volumeSegments: Array.isArray(parsed.volumeSegments) ? parsed.volumeSegments : [{ id: 'vs1', title: '第1~3章', outline: '', order: 1 }],
            draftOutline: parsed.draftOutline || ''
          };
        }
      } catch (err) {
        // Not standard JSON, proceed to TXT/Metadata parsing
      }

      // 2. Try embedded metadata header in TXT
      if (!importedBook) {
        try {
          const match = content.match(/@@@NOVELIST_METADATA_START@@@([\s\S]+?)@@@NOVELIST_METADATA_END@@@/);
          if (match && match[1]) {
            const rawBase64 = match[1].trim();
            const decodedJson = decodeURIComponent(escape(atob(rawBase64)));
            const parsed = JSON.parse(decodedJson);
            if (parsed && typeof parsed === 'object' && parsed.title) {
              importedBook = {
                ...parsed,
                id: 'imp_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6)
              };
            }
          }
        } catch (err) {
          console.error("Failed to parse system metadata from TXT", err);
        }
      }

      // 3. Relaxed TXT chapter extraction if raw text
      if (!importedBook) {
        const parsedBodyChapters = parseImportedNovelBody(content);
        let chaptersList: Chapter[] = [];

        if (parsedBodyChapters.length > 0 && !(parsedBodyChapters.length === 1 && !parsedBodyChapters[0].hasExplicitTitle && !content.trim().startsWith('第') && !content.trim().startsWith('Chapter') && !content.trim().startsWith('【第') && !content.trim().startsWith('序章'))) {
          chaptersList = parsedBodyChapters.map((b, idx) => ({
            id: `c_${Date.now()}_${idx}`,
            title: b.title,
            outline: '',
            content: b.content,
            order: b.chapterNum || (idx + 1)
          }));
        } else {
          const parsedBlocks = parseImportedChapterOutlines(content);
          if (parsedBlocks.length > 0) {
            chaptersList = parsedBlocks.map((blk, idx) => ({
              id: `c_${Date.now()}_${idx}`,
              title: blk.title,
              outline: blk.outline,
              content: blk.outline, // fill text/outline
              order: blk.chapterNum || (idx + 1)
            }));
          } else {
            chaptersList = [{ id: 'c1', title: '第一章：导入正文', outline: '', content: content, order: 1 }];
          }
        }

        importedBook = {
          id: Date.now().toString(),
          title: file.name.replace(/\.[^/.]+$/, ''),
          description: '从本地导入的书籍项目',
          constitution: '',
          fullOutline: '',
          fullOutlineAuthorStatement: '',
          characters: [],
          items: [],
          mainPlot: '',
          subPlots: [],
          settingsCards: [],
          styleAnchor: '',
          basePrompt: '你是一个资深网络小说作家。请根据以下小说宪章（设定）和本章大纲，撰写这一章正文内容。',
          continuePrompt: '你是一个网络小说续写大师...',
          previousStorySummary: '',
          chapters: chaptersList,
          volumes: [{ id: 'v1', title: '第一卷', outline: '', order: 1 }],
          volumeSegments: [{ id: 'vs1', title: '第1~3章', outline: '', order: 1 }],
          draftOutline: ''
        };
      }
      
      const updated = [...books, importedBook];
      setBooks(updated);
      saveStoredBooksSync(updated);
      alert(`导入成功！已成功生成书籍《${importedBook.title}》（包含 ${importedBook.chapters.length} 章内容）`);
    };
    reader.readAsText(file);
  };

  const bookStatsList = books.map(b => {
    const recorded = getBookTodayWrittenWords(b);
    return {
      id: b.id,
      title: b.title,
      words: recorded
    };
  });

  const activeBookStatsList = bookStatsList.filter(item => item.words > 0);
  const totalTodayWords = bookStatsList.reduce((acc, curr) => acc + curr.words, 0);

  return (
    <div className="min-h-screen bg-gray-50 p-6 select-none">
      <div className="max-w-6xl mx-auto">
        <header className="relative flex flex-col items-center justify-center mb-10 pt-4">
          {/* Top Right Reference Doc Button */}
          <div className="absolute right-0 top-0">
            <button
              onClick={() => setIsBookshelfExampleDocOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-200 hover:bg-indigo-50 hover:border-indigo-150 rounded-xl text-xs font-medium shadow-2xs transition-all text-gray-500 hover:text-indigo-600 cursor-pointer active:scale-95"
              title="查看小说全量/数据/文本导入标准示范文档"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-600" />
              示范文档
            </button>
          </div>

          {/* 码字统计 UI */}
          <div className="w-full max-w-2xl bg-white border border-gray-200/80 rounded-2xl px-6 py-4 mb-6 shadow-2xs flex flex-col items-center justify-center gap-1.5 transition-all text-center">
            <div className="text-sm font-extrabold text-gray-800 tracking-wide">
              今日共码字：<span className="text-indigo-600 font-black text-base">{totalTodayWords}</span>
            </div>
            <div className="text-xs text-gray-600 font-medium leading-relaxed max-w-xl text-center break-words">
              {activeBookStatsList.length > 0 ? (
                activeBookStatsList.map((item, idx) => (
                  <span key={item.id}>
                    <span>{item.title}+{item.words}</span>
                    {idx < activeBookStatsList.length - 1 ? '；' : ''}
                  </span>
                ))
              ) : (
                <span className="text-gray-400">今日暂无新增码字数据</span>
              )}
            </div>
          </div>

          {/* 四个大小一致且整体居中的按钮：模型，撤回，导入，新建 */}
          <div className="flex items-center justify-center gap-3 sm:gap-4 flex-wrap">
            <button
              onClick={() => setShowModelModal(true)}
              className="w-24 sm:w-28 h-10 flex items-center justify-center gap-1.5 bg-white border border-gray-200 rounded-xl text-xs sm:text-sm font-bold shadow-2xs transition-all text-gray-700 hover:text-indigo-600 hover:bg-indigo-50/50 hover:border-indigo-200 active:scale-95 cursor-pointer select-none"
              title="配置与切换 AI 写作模型"
            >
              <Cpu className="w-4 h-4 text-indigo-600" />
              <span>模型</span>
            </button>

            <button
              onClick={triggerBooksUndo}
              disabled={booksHistory.length === 0}
              className={cn(
                "w-24 sm:w-28 h-10 flex items-center justify-center gap-1.5 bg-white border rounded-xl text-xs sm:text-sm font-bold shadow-2xs transition-all select-none",
                booksHistory.length === 0
                  ? "border-gray-200 text-gray-300 opacity-60 cursor-not-allowed"
                  : "border-gray-200 text-gray-700 hover:text-indigo-600 hover:bg-indigo-50/50 hover:border-indigo-200 active:scale-95 cursor-pointer"
              )}
              title={booksHistory.length === 0 ? "暂无可以撤回的操作" : "撤回上一步书架操作"}
            >
              <Undo className="w-4 h-4 text-indigo-600" />
              <span>撤回</span>
            </button>

            <label className="w-24 sm:w-28 h-10 flex items-center justify-center gap-1.5 bg-white border border-gray-200 hover:border-indigo-200 hover:bg-indigo-50/50 rounded-xl cursor-pointer text-xs sm:text-sm font-bold text-gray-700 hover:text-indigo-600 shadow-2xs transition-all active:scale-95 select-none">
              <Upload className="w-4 h-4 text-indigo-600" />
              <span>导入</span>
              <input type="file" accept=".txt,.json" className="hidden" onChange={handleFileUpload} />
            </label>

            <button 
              onClick={addNewBook}
              className="w-24 sm:w-28 h-10 flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-2xs text-xs sm:text-sm font-bold active:scale-95 transition-all cursor-pointer select-none"
            >
              <Plus className="w-4 h-4" />
              <span>新建</span>
            </button>
          </div>
        </header>

        {/* 书籍切换位置状态提示横幅 */}
        <AnimatePresence>
          {swappingBookId && (
            <motion.div 
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mb-6 p-3 sm:p-4 bg-gradient-to-r from-indigo-50/95 via-purple-50/90 to-amber-50/95 border border-indigo-200/90 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-xs"
            >
              <div className="flex items-center gap-2.5 text-xs sm:text-sm text-indigo-950 font-medium">
                <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <ArrowRightLeft className="w-3.5 h-3.5 animate-pulse" />
                </span>
                <span>
                  已进入书架位置切换状态：已选定 <strong className="text-indigo-700 font-bold">《{books.find(b => b.id === swappingBookId)?.title || '未命名'}》</strong>，请点击任意目标书籍右侧中间的 <strong>“切换位置”</strong> 按钮完成对调。
                </span>
              </div>
              <button
                onClick={() => {
                  setSwappingBookId(null);
                  setSwapToast(null);
                }}
                className="px-3 py-1.5 bg-white hover:bg-gray-100 text-gray-700 text-xs font-bold rounded-xl border border-gray-200/80 transition-all cursor-pointer shadow-2xs active:scale-95 shrink-0"
              >
                取消对调
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 提示浮动气泡 */}
        <AnimatePresence>
          {swapToast && (
            <motion.div 
              initial={{ opacity: 0, y: -10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.95 }}
              className="fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900/90 backdrop-blur-md text-white text-xs sm:text-sm font-bold px-4 py-2.5 rounded-2xl shadow-xl border border-slate-700/60 flex items-center gap-2 max-w-[90vw] pointer-events-none"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{swapToast}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
          {books.map(book => (
            <motion.div
              layout
              layoutId={book.id}
              key={book.id}
              onMouseDown={() => startPress(book)}
              onMouseUp={() => endPress(book)}
              onMouseLeave={handleTouchMove}
              onTouchStart={(e) => { startPress(book); }}
              onTouchEnd={() => endPress(book)}
              onTouchMove={handleTouchMove}
              className="group cursor-pointer relative"
              title={
                swappingBookId === book.id
                  ? "已选定，点击右侧中间按钮可取消对调"
                  : swappingBookId
                    ? "点击右侧中间按钮完成位置对调"
                    : "长按编辑封面"
              }
            >
              <div className={cn(
                "aspect-[3/4] bg-white rounded-2xl shadow-sm border p-4.5 flex flex-col justify-between transition-all transform duration-200 relative overflow-hidden",
                swappingBookId === book.id
                  ? "border-indigo-500 ring-2 ring-indigo-500 shadow-md bg-indigo-50/20 -translate-y-1"
                  : swappingBookId
                    ? "border-gray-200 hover:border-amber-300 hover:shadow-md"
                    : "border-gray-150 group-hover:shadow-md group-hover:border-indigo-150 group-hover:-translate-y-1"
              )}>
                <div className="absolute top-0 left-0 w-2 h-full bg-indigo-600 opacity-20 group-hover:opacity-40 transition-opacity"></div>
                
                {/* 待交换状态徽章 */}
                {swappingBookId === book.id && (
                  <div className="absolute top-3 left-3 bg-indigo-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-md shadow-xs animate-pulse z-20 flex items-center gap-1">
                    <ArrowRightLeft className="w-2.5 h-2.5" />
                    <span>选定待换</span>
                  </div>
                )}

                {/* Individual Book Delete Trash Icon */}
                <button
                  onPointerDown={(e) => startDeleteHold(e, book.id, book.title)}
                  onPointerUp={(e) => stopDeleteHold(e, book.id, book.title, true)}
                  onPointerLeave={(e) => stopDeleteHold(e, book.id, book.title, false)}
                  onPointerCancel={(e) => stopDeleteHold(e, book.id, book.title, false)}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center bg-rose-50 hover:bg-rose-100 text-rose-500 rounded-xl hover:text-rose-700 transition-all z-20 shadow-sm border border-rose-100/60 opacity-100 md:opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer select-none"
                  title="点击删除或长按2秒直接删除"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  
                  {holdingDeleteId === book.id && (
                    <svg className="absolute inset-0 w-8 h-8 transform -rotate-90 pointer-events-none z-30">
                      <circle
                        cx="16"
                        cy="16"
                        r="12"
                        stroke="rgba(239, 68, 68, 0.15)"
                        strokeWidth="2.5"
                        fill="transparent"
                      />
                      <circle
                        cx="16"
                        cy="16"
                        r="12"
                        stroke="rgb(239, 68, 68)"
                        strokeWidth="2.5"
                        fill="transparent"
                        strokeDasharray={`${2 * Math.PI * 12}`}
                        strokeDashoffset={`${2 * Math.PI * 12 * (1 - deleteProgress / 100)}`}
                        strokeLinecap="round"
                      />
                    </svg>
                  )}
                </button>

                {/* 封面右侧中间：切换位置按钮 */}
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                  }}
                  onMouseUp={(e) => {
                    e.stopPropagation();
                  }}
                  onTouchStart={(e) => {
                    e.stopPropagation();
                  }}
                  onTouchEnd={(e) => {
                    e.stopPropagation();
                  }}
                  onClick={(e) => handleSwapClick(e, book)}
                  className={cn(
                    "absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 sm:w-8.5 sm:h-8.5 flex items-center justify-center rounded-xl shadow-xs transition-all cursor-pointer select-none",
                    swappingBookId === book.id
                      ? "bg-indigo-600 text-white border border-indigo-600 shadow-md ring-4 ring-indigo-500/25 scale-110"
                      : swappingBookId
                        ? "bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-300 shadow-sm opacity-100 ring-2 ring-amber-400/40 hover:scale-110"
                        : "bg-white/95 hover:bg-indigo-50 text-gray-400 hover:text-indigo-600 border border-gray-200 hover:border-indigo-300 opacity-90 sm:opacity-0 group-hover:opacity-100 focus:opacity-100 hover:scale-105"
                  )}
                  title={
                    swappingBookId === book.id
                      ? "已进入切换位置状态（点击取消）"
                      : swappingBookId
                        ? `点击与《${books.find(b => b.id === swappingBookId)?.title}》互换位置`
                        : "点击进入书籍切换位置状态"
                  }
                >
                  <ArrowRightLeft className={cn(
                    "w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform",
                    swappingBookId === book.id && "animate-pulse"
                  )} />
                </button>

                <div className="pl-3.5 pt-1 pr-8">
                  <h3 className="font-bold text-gray-800 line-clamp-2 leading-snug group-hover:text-indigo-900 transition-colors">{book.title}</h3>
                  <p className="text-xs text-gray-400 mt-2.5 line-clamp-4 leading-relaxed">{book.description || '暂无简介'}</p>
                </div>
                <div className="pl-3.5 flex justify-between items-end">
                  <span className="text-[10px] text-gray-400 font-mono tracking-widest">{book.chapters?.length || 0} CHAPTERS</span>
                  <BookIcon className="w-4.5 h-4.5 text-gray-300 group-hover:text-indigo-500 transition-colors" />
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </div>

      {/* Bookshelf Editing Modal */}
      <AnimatePresence>
        {editingBook && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }} 
              exit={{ scale: 0.95, opacity: 0 }} 
              className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl border border-gray-105 flex flex-col gap-4 relative"
            >
              <button 
                onClick={() => setEditingBook(null)}
                className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-gray-100 text-gray-450 hover:text-gray-700 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex gap-3 items-center mb-1">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center">
                  <BookIcon className="w-5 h-5 text-indigo-600" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 text-lg">编辑书籍信息</h3>
                  <p className="text-xs text-gray-450">修改封面上的书名与简介信息</p>
                </div>
              </div>

              <div className="space-y-4 my-2">
                <div>
                  <label className="block text-xs font-bold text-gray-505 uppercase tracking-wider mb-1.5">书籍标题</label>
                  <input 
                    type="text"
                    value={editTitle}
                    onChange={e => setEditTitle(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 transition-all font-bold text-gray-800"
                    placeholder="请输入小说名字..."
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-505 uppercase tracking-wider mb-1.5">内容简介</label>
                  <textarea 
                    value={editDesc}
                    onChange={e => setEditDesc(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 p-4 h-28 text-sm outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 transition-all text-gray-700 leading-relaxed resize-none"
                    placeholder="请输入书籍简介..."
                  />
                </div>
              </div>

              <div className="flex justify-between items-center mt-3 pt-2 border-t border-gray-100">
                <button 
                  onClick={() => deleteBook(editingBook.id, editingBook.title)}
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 hover:text-rose-700 active:scale-95 rounded-xl transition-all cursor-pointer border border-rose-100/80 shadow-2xs"
                  title="直接彻底删除此书籍"
                >
                  <Trash2 className="w-4 h-4 text-rose-600" />
                  彻底删除
                </button>

                <div className="flex gap-2">
                  <button 
                    onClick={() => setEditingBook(null)}
                    className="px-4 py-2 text-sm font-semibold text-gray-550 hover:bg-gray-100 rounded-xl transition-all"
                  >
                    取消
                  </button>
                  <button 
                    onClick={saveBookEdits}
                    className="px-5 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 shadow-sm active:scale-95 transition-all"
                  >
                    保存修改
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}

        {/* AI Model Management Modal */}
        {showModelModal && (
          <div className="fixed inset-0 flex items-center justify-center p-4 z-[90]">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowModelModal(false)}
              className="fixed inset-0 bg-black/30 backdrop-blur-[2px] z-[90]"
            />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="relative bg-white rounded-3xl shadow-2xl border border-gray-100 w-full max-w-xl max-h-[85vh] overflow-y-auto z-[100] p-6 sm:p-8 flex flex-col gap-6"
            >
              {/* Header */}
              <div className="flex justify-between items-start border-b pb-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                    <Cpu className="w-5 h-5 text-indigo-600" />
                    AI 写作模型配置中心
                  </h3>
                  <p className="text-xs text-gray-400 mt-1">
                    自如切换模型，导入您独持的 API keys 秘钥，打破免费请求限额困扰。
                  </p>
                </div>
                <button 
                  onClick={() => setShowModelModal(false)} 
                  className="p-1 px-2.5 rounded-full hover:bg-gray-100 text-gray-400 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {modelSuccessMsg && (
                <div className="flex items-center gap-2 p-2.5 px-3.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-2xl text-xs font-bold animate-in fade-in duration-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{modelSuccessMsg}</span>
                </div>
              )}
              {modelErrorMsg && (
                <div className="flex items-center gap-2 p-2.5 px-3.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl text-xs font-bold animate-in fade-in duration-200">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{modelErrorMsg}</span>
                </div>
              )}

              {/* Existing Models List */}
              <div>
                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2.5 flex justify-between items-center">
                  <span className="flex items-center gap-1.5">
                    <span>选择目前激活使用的模型</span>
                    <span className="text-[10px] text-gray-400 font-normal normal-case">（点击卡片立即切换，点击编辑修改配置）</span>
                  </span>
                  <button 
                    onClick={() => {
                      setCustomModels(prev => {
                        const updated = prev.map(m => {
                          if (m.id === 'gemini-3.5-flash') {
                            return { ...m, remainingTokens: 20 };
                          }
                          return m;
                        });
                        safeLocalStorageSet('novelist_custom_models', JSON.stringify(updated));
                        return updated;
                      });
                      setModelSuccessMsg("系统内置 Gemini-3.5-flash 的今日免费额度已充值/重置至 20 次请求！");
                      setTimeout(() => setModelSuccessMsg(null), 3000);
                    }}
                    className="text-[10px] text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded-full font-semibold transition-all cursor-pointer"
                  >
                    ⚡ 重置系统内置额度
                  </button>
                </h4>
                
                <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                  {customModels.map((m) => {
                    const isActive = activeModelId === m.id;
                    const isEditing = editingModelId === m.id;
                    const canDelete = m.id !== 'gemini-3.5-flash' || customModels.length > 1;

                    return (
                      <div 
                        key={m.id}
                        onClick={() => handleSelectActiveModel(m)}
                        title={isActive ? "当前已激活模型" : "点击切换使用该模型"}
                        className={cn(
                          "flex items-center justify-between p-3.5 rounded-2xl border transition-all cursor-pointer select-none relative group",
                          isEditing
                            ? "border-amber-500 bg-amber-50/40 ring-2 ring-amber-500/20"
                            : isActive 
                            ? "border-indigo-600 bg-indigo-50/30 ring-2 ring-indigo-600/10"
                            : "border-gray-200 hover:border-gray-300 bg-white"
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1 mr-2">
                          <div className={cn(
                            "w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs uppercase shrink-0",
                            m.provider === 'gemini' ? "bg-amber-50 text-amber-600" :
                            m.provider === 'deepseek' ? "bg-blue-50 text-blue-600 font-extrabold" :
                            m.provider === 'custom' ? "bg-purple-50 text-purple-600" : "bg-emerald-50 text-emerald-600"
                          )}>
                            {m.provider ? m.provider.slice(0, 2) : 'GM'}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-gray-700 flex items-center gap-1.5 flex-wrap">
                              <span className="truncate">{m.name}</span>
                              {m.id === 'gemini-3.5-flash' && (
                                <span className="text-[10px] font-normal text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 shrink-0">
                                  内置
                                </span>
                              )}
                              {isActive && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0 shadow-xs border text-indigo-700 bg-indigo-100/80 border-indigo-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 animate-pulse" />
                                  当前激活使用中
                                </span>
                              )}
                              {isEditing && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full shrink-0">
                                  <Edit3 className="w-3 h-3 text-amber-700" />
                                  编辑中
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-gray-400 mt-0.5 truncate">
                              {m.modelName || '未知模型'} {m.baseUrl ? `(${m.baseUrl})` : ''}
                            </div>
                          </div>
                        </div>

                        <div 
                          className="flex items-center gap-2 shrink-0" 
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectActiveModel(m);
                            }}
                            className={cn(
                              "flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-95",
                              isActive
                                ? "text-white bg-indigo-600 hover:bg-indigo-700 border border-indigo-600 ring-2 ring-indigo-200"
                                : "text-indigo-600 hover:text-white bg-indigo-50 hover:bg-indigo-600 border border-indigo-200"
                            )}
                            title={isActive ? `当前正在使用模型《${m.name}》` : `点击切换使用模型《${m.name}》`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>使用</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startEditModel(m);
                            }}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-gray-700 hover:text-indigo-600 bg-gray-50 hover:bg-indigo-50 border border-gray-200 hover:border-indigo-200 transition-all cursor-pointer shadow-xs active:scale-95"
                            title={`点击进入编辑模型《${m.name}》配置`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>编辑</span>
                          </button>

                          {canDelete && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteModel(m.id, m.name);
                              }}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-rose-600 hover:text-white bg-rose-50 hover:bg-rose-600 border border-rose-200 transition-all cursor-pointer shadow-xs active:scale-95"
                              title={`删除模型《${m.name}》`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>删除</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Add / Edit Model Form */}
              <div id="bookshelf-model-form-section" className="border-t pt-4 scroll-mt-4">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                    {editingModelId ? (
                      <>
                        <Edit3 className="w-4 h-4 text-indigo-600" />
                        <span>重新编辑模型配置《{newModelName || '模型'}》</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5 text-gray-500" />
                        <span>配置并添加自选模型通道</span>
                      </>
                    )}
                  </h4>
                  {editingModelId && (
                    <button
                      type="button"
                      onClick={cancelEditModel}
                      className="text-xs text-gray-500 hover:text-gray-800 bg-gray-100 hover:bg-gray-200 px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      取消重新编辑
                    </button>
                  )}
                </div>

                {editingModelId && (
                  <div className="mb-3 p-2.5 bg-indigo-50/70 border border-indigo-200 rounded-xl text-xs text-indigo-800 flex items-center gap-2">
                    <Edit3 className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>您正在重新编辑模型<strong>《{newModelName}》</strong>的配置参数，修改完成后请点击下方「保存修改」生效。</span>
                  </div>
                )}

                <div className="space-y-3 bg-gray-50/50 p-4 rounded-2xl border border-gray-100">
                  {/* Provider Choice */}
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">接口通道/运营商类型</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setNewModelProvider('deepseek');
                          setNewModelIdentifier('deepseek-chat');
                          setNewModelName('DeepSeek 官方通道');
                          setNewModelBaseUrl('https://api.deepseek.com');
                        }}
                        className={cn(
                          "py-1.5 px-2 rounded-xl border text-xs font-bold transition-all text-center",
                          newModelProvider === 'deepseek' 
                            ? "border-blue-600 bg-blue-50 text-blue-700 font-extrabold"
                            : "border-gray-200 hover:bg-white text-gray-500"
                        )}
                      >
                        DeepSeek 官方通道
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNewModelProvider('openai');
                          setNewModelIdentifier('gpt-4o-mini');
                          setNewModelName('OpenAI 兼容通道');
                          setNewModelBaseUrl('https://api.openai.com/v1');
                        }}
                        className={cn(
                          "py-1.5 px-2 rounded-xl border text-xs font-bold transition-all text-center",
                          newModelProvider === 'openai' 
                            ? "border-emerald-600 bg-emerald-50 text-emerald-700 font-extrabold"
                            : "border-gray-200 hover:bg-white text-gray-500"
                        )}
                      >
                        OpenAI 兼容易构通道
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNewModelProvider('gemini');
                          setNewModelIdentifier('gemini-2.5-flash');
                          setNewModelName('Gemini 官方原生');
                          setNewModelBaseUrl('');
                        }}
                        className={cn(
                          "py-1.5 px-2 rounded-xl border text-xs font-bold transition-all text-center",
                          newModelProvider === 'gemini' 
                            ? "border-amber-600 bg-amber-50 text-amber-700 font-extrabold"
                            : "border-gray-200 hover:bg-white text-gray-500"
                        )}
                      >
                        Gemini 官方原生通道
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNewModelProvider('custom');
                          setNewModelIdentifier('moonshot-v1-8k');
                          setNewModelName('其他自选/多模型中转通道');
                          setNewModelBaseUrl('');
                        }}
                        className={cn(
                          "py-1.5 px-2 rounded-xl border text-xs font-bold transition-all text-center",
                          newModelProvider === 'custom' 
                            ? "border-purple-600 bg-purple-50 text-purple-700 font-extrabold"
                            : "border-gray-200 hover:bg-white text-gray-500"
                        )}
                      >
                        其他自定义易构通道
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {/* Custom Title */}
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1 block">模型别名 (UI显示)</label>
                      <input 
                        type="text"
                        value={newModelName}
                        onChange={e => setNewModelName(e.target.value)}
                        className="w-full text-xs rounded-xl border bg-white border-gray-200 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 transition-all text-gray-700 font-semibold"
                        placeholder="e.g. 自用无限通道"
                      />
                    </div>

                    {/* Model Identifier */}
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1 block">模型标识名 identifier</label>
                      <input 
                        type="text"
                        value={newModelIdentifier}
                        onChange={e => setNewModelIdentifier(e.target.value)}
                        className="w-full text-xs rounded-xl border bg-white border-gray-200 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 transition-all font-mono text-gray-650"
                        placeholder="e.g. deepseek-chat, gpt-4o 或 gemini-2.5-pro"
                      />
                    </div>
                  </div>

                  {/* API Key */}
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">API Key 授权密钥 (密钥)</label>
                    <input 
                      type="password"
                      value={newModelApiKey}
                      onChange={e => setNewModelApiKey(e.target.value)}
                      autoComplete="new-password"
                      spellCheck={false}
                      className="w-full text-xs rounded-xl border bg-white border-gray-200 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 transition-all font-mono text-gray-700"
                      placeholder="输入 API Key，我们将极力保护其本地隐私安全..."
                    />
                    {newModelApiKey && /[^\x00-\x7F]/.test(newModelApiKey) && (
                      <p className="text-[10px] text-red-500 mt-1 font-semibold">
                        ⚠️ 警告：检测到中文字符或非 ASC-II 码字符，请确保非浏览器自动填充密码或中文空格！
                      </p>
                    )}
                  </div>

                  {/* Base URL (Optional) */}
                  {newModelProvider !== 'gemini' && (
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">自定义接口中转地址 Base URL (可填代理网关/选填)</label>
                      <input 
                        type="text"
                        value={newModelBaseUrl}
                        onChange={e => setNewModelBaseUrl(e.target.value)}
                        className="w-full text-xs rounded-xl border bg-white border-gray-200 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 transition-all font-mono text-gray-650"
                        placeholder={
                          newModelProvider === 'deepseek'
                            ? "e.g. https://api.deepseek.com (留空则默认官方站)"
                            : newModelProvider === 'custom'
                            ? "e.g. https://api.siliconflow.cn/v1 (输入中转接口地址)"
                            : "e.g. https://api.openai-sub.com/v1 (留空则默认官方站)"
                        }
                      />
                    </div>
                  )}

                  {/* Simulated remaining tokens */}
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">设置初始可用 Token 额度数</label>
                    <input 
                      type="number"
                      value={newModelRemainingTokens}
                      onChange={e => setNewModelRemainingTokens(Number(e.target.value))}
                      className="w-full text-xs rounded-xl border bg-white border-gray-200 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 transition-all font-mono text-gray-650"
                      placeholder="e.g. 1000000"
                    />
                  </div>

                  {/* Action Buttons: Add vs Save Modification */}
                  <div className="pt-2 flex justify-end gap-2">
                    {editingModelId ? (
                      <>
                        <button
                          type="button"
                          onClick={cancelEditModel}
                          className="px-4 py-2 bg-gray-100 text-gray-650 rounded-xl text-xs font-bold hover:bg-gray-200 transition-all cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveEditedModel}
                          className="px-6 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 shadow-sm active:scale-95 transition-all text-center flex items-center gap-1.5 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          保存修改
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={handleAddModel}
                        className="px-6 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 shadow-sm active:scale-95 transition-all text-center flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        添加
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

const DEFAULT_REFINE_PROMPT = "全方位对当前的“五感、两性、AI率”指标（画面感、代入感、沉浸感、爽感、流畅感、趣味性、逻辑性）进行深度词组优化与气氛专项升级，重构动作、人设与高潮打脸。必须完美遵守书籍宪章与背景，同时把总字数微调并精细控制在 2200～2500 字黄金区间内。";

const DEFAULT_EXPAND_PROMPT = "当前章节字数不足 2200 字，属于偏短。请在不拖沓、不无病呻吟的前提下，精细地增加环境气氛渲染、角色神态动作心理描写、战斗或功法细节，对当前正文进行深度扩写重构，使总字数生命式自然增长并完美契合在 2200～2500 字黄金区间内。";

const DEFAULT_SHRINK_PROMPT = "当前章节字数超过 2500 字，属于较长。请对本章正文进行高度脱水、提纯与精炼，清除冗余累赘的口水废话描写，保留关键矛盾碰撞、核心精彩对话与剧情冲突高潮，使总字数完美精简并收拢在 2200～2500 字黄金区间内。";

const DEFAULT_AUDIT_PROMPT = `你是一位经验丰富、眼光严谨的小说内容主编兼资深审读专家。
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

const DEFAULT_CHAPTER_OUTLINE_REFERENCE_FORMAT = `【本章核心剧情（约500字大白话章纲）】：
- 【起因与开局】：男主做了什么事、处于何种境地或遇到了什么人/危机事件。
- 【心理与动机】：男主内心在想什么、真实目的是什么、有何考量与打算。
- 【行动与发展】：之后男主具体采取了什么行动或手段，事情如何一步步推进，发生了什么意料之中或意料之外的冲突/交锋。
- 【结果与悬念】：事件推进到了什么阶段，男主达成了什么结果，给后续剧情留下了什么钩子或发展方向。`;

const STANDARD_IMPORT_OUTLINE_DEMO_TEXT = `第一章 初始之地
【本章看点】：少年林凡从天绝崖掉落古洞，意料之外获得仙帝玉佩与混沌乾坤诀。
【详细分镜规划】：
- 幕起(1-500字)：悬崖绝壁风声呼啸，林凡被同门追杀，伤重吐血坠崖。
- 发展(500-1500字)：在急速坠落中，祖传玉佩吸收鲜血爆破亮光，化解冲击力。
- 高潮(1500-2200字)：古洞中醒来，玉佩化作仙帝残魂并传授乾坤诀，伤势瞬间痊愈。
- 幕落(2200-2500字)：林凡盘膝修炼突破第一重，眼中闪过凌厉寒芒，决定重返宗门。

第二章 遭遇危机
【本章看点】：林凡暗中返回宗门外门，遭遇仇敌林傲当众挑衅与逼迫。
【详细分镜规划】：
- 幕起(1-500字)：宗门演武场热闹非凡，林凡低调现身登记领药。
- 发展(500-1500字)：林傲带着跟班阻拦，当众嘲讽林凡是废物并索要玉佩。
- 高潮(1500-2200字)：林凡冷笑拒绝，林傲怒极出手，林凡一掌反制将林傲击退三步。
- 幕落(2200-2500字)：全场哗然，林傲脸色铁青下达生死擂台决斗约战。

第3章 绝地反击
【本章看点】：生死擂台之上，林凡施展乾坤掌以弱胜强打脸林傲。
【详细分镜规划】：
- 幕起：生死擂台四周人山人海，长老亲自下场主持。
- 发展：林傲抢先发难施展狂风剑法，寒芒笼罩林凡要害。
- 高潮：林凡侧身避开，运转乾坤造化之力，一拳轰碎剑芒并重创林傲。
- 幕落：全场震惊无言，林凡取回尊严与资源，名震外门。`;

const STANDARD_FULL_BOOK_JSON_DEMO_TEXT = `{
  "title": "修罗天帝诀",
  "description": "少年林凡绝地崛起，执掌修罗乾坤，一剑镇压诸天万界。",
  "constitution": "【世界观设定】：\\n1. 境界划分：炼气、筑基、金丹、元婴、化神、返虚、合体、大乘、仙帝。\\n2. 势力布局：东荒、南岭、西漠、北原、中州圣域。\\n3. 神兵古宝：乾坤戒、修罗剑、九龙造化鼎。",
  "fullOutline": "全书总纲：从外门杂役弟子崛起，揭开远古仙魔大战真相，最终打穿诸天重塑神道规则。",
  "characters": [
    { "id": "char_1", "name": "林凡", "role": "主角", "description": "坚毅果敢，重情重义，拥有乾坤造化圣体。" },
    { "id": "char_2", "name": "苏清歌", "role": "女主", "description": "太阴圣地圣女，冰清玉洁，暗中守护林凡。" }
  ],
  "chapters": [
    {
      "id": "c1",
      "title": "第一章 初始之地",
      "outline": "林凡坠崖获乾坤圣体传承",
      "content": "悬崖绝壁，风声如雷。林凡浑身鲜血淋漓，冷冷看着逼近的追兵...\\n（此处填入第一章正文）",
      "order": 1
    },
    {
      "id": "c2",
      "title": "第二章 遭遇危机",
      "outline": "回到外门遇挑衅，下达生死约战",
      "content": "演武场上人声鼎沸。林凡踏着晨曦缓缓走来...\\n（此处填入第二章正文）",
      "order": 2
    }
  ]
}`;

function parseChineseNumber(str: string): number | null {
  if (!str) return null;
  const trimmed = str.trim().replace(/[０-９]/g, (s) => String.fromCharCode(s.charCodeAt(0) - 0xfee0));
  if (/^\d+$/.test(trimmed)) {
    return parseInt(trimmed, 10);
  }

  const chineseMap: Record<string, number> = {
    '零': 0, '〇': 0,
    '一': 1, '二': 2, '两': 2, '三': 3, '四': 4,
    '五': 5, '六': 6, '七': 7, '八': 8, '九': 9
  };

  if (trimmed.length === 1 && chineseMap[trimmed] !== undefined) {
    return chineseMap[trimmed];
  }

  let total = 0;
  let section = 0;
  let number = 0;

  for (let i = 0; i < trimmed.length; i++) {
    const char = trimmed[i];
    if (chineseMap[char] !== undefined) {
      number = chineseMap[char];
    } else if (char === '十') {
      if (number === 0) number = 1;
      section += number * 10;
      number = 0;
    } else if (char === '百') {
      if (number === 0) number = 1;
      section += number * 100;
      number = 0;
    } else if (char === '千') {
      if (number === 0) number = 1;
      section += number * 1000;
      number = 0;
    } else if (char === '万') {
      if (number === 0 && section === 0) number = 1;
      section = (section + number) * 10000;
      total += section;
      section = 0;
      number = 0;
    }
  }

  total += section + number;
  return total > 0 ? total : null;
}

/**
 * Standardizes chapter titles by converting Chinese numerals (e.g., "第十一章 标题" or "第十一章")
 * to Arabic numerals ("第11章 标题" or "第11章").
 */
function convertChineseChapterTitleToArabic(title: string): string {
  if (!title) return '';
  return title.replace(/第\s*([0-9０-９]+|[一二三四五六七八九十百千万零〇两]+)\s*([章回节集话])(?:[ \t]*[:：\-—]?[ \t]*([^\n\r]*))?/g, (_, numStr, unit, sub) => {
    const num = parseChineseNumber(numStr);
    const n = num !== null ? num : numStr;
    const cleanSub = (sub || '').trim().replace(/^[:：\-—\s]+/, '').replace(/[】\]]+$/, '').trim();
    return cleanSub ? `第${n}${unit} ${cleanSub}` : `第${n}${unit}`;
  });
}

interface ParsedChapterBlock {
  chapterNum: number | null;
  title: string;
  outline: string;
}

function parseImportedChapterOutlines(text: string): ParsedChapterBlock[] {
  if (!text || !text.trim()) return [];

  // Normalize Windows \r\n and \r to standard \n
  const normalizedText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Multi-pattern regex for relaxed chapter header matching
  const chapterHeaderRegex = /(?:^|\n)[ \t]*((?:第\s*([0-9一二三四五六七八九十百千万]+)\s*[章回节集话]|Chapter\s*([0-9]+)|[【\[]第?\s*([0-9一二三四五六七八九十百千万]+)\s*[章回节集话]?[】\]]|([0-9]+)\s*[.、])[^\n]*)/gi;

  const matches: { index: number; fullMatchLength: number; fullHeader: string; numStr: string }[] = [];
  let match: RegExpExecArray | null;

  while ((match = chapterHeaderRegex.exec(normalizedText)) !== null) {
    const fullHeader = match[1].trim();
    const numStr = match[2] || match[3] || match[4] || match[5] || '';
    matches.push({
      index: match.index,
      fullMatchLength: match[0].length,
      fullHeader,
      numStr
    });
  }

  const results: ParsedChapterBlock[] = [];

  if (matches.length > 0) {
    for (let i = 0; i < matches.length; i++) {
      const current = matches[i];
      const next = matches[i + 1];

      const parsedNum = current.numStr ? parseChineseNumber(current.numStr) : null;
      const chapterNum = parsedNum !== null ? parsedNum : (i + 1);

      const contentStart = current.index + current.fullMatchLength;
      const contentEnd = next ? next.index : normalizedText.length;

      let outlineText = normalizedText.slice(contentStart, contentEnd).trim();

      results.push({
        chapterNum,
        title: convertChineseChapterTitleToArabic(current.fullHeader),
        outline: outlineText
      });
    }
    return results;
  }

  // Fallback tolerant parser: If no explicit headers are matched, split by double empty lines or paragraph chunks!
  const paragraphs = normalizedText.split(/\n\s*\n+/).map(p => p.trim()).filter(Boolean);
  if (paragraphs.length > 0) {
    paragraphs.forEach((p, idx) => {
      const chapterNum = idx + 1;
      const lines = p.split('\n');
      let title = `第${chapterNum}章：导入章纲`;
      let outline = p;
      if (lines.length > 1 && lines[0].length < 35) {
        title = lines[0].trim();
        outline = lines.slice(1).join('\n').trim();
      }
      results.push({
        chapterNum,
        title,
        outline
      });
    });
  }

  return results;
}

export interface ParsedBodyChapter {
  chapterNum: number | null;
  rawHeader: string;
  title: string;
  subTitle?: string;
  hasExplicitTitle: boolean;
  content: string;
  wordCount: number;
}

const STANDARD_IMPORT_BODY_DEMO_TEXT = `第1章 空降异世界
李林猛地睁开双眼，刺鼻的消毒水味混合着某种腐败的恶臭直冲天灵盖。
“这里是……厕所？”
门外传来沉重的拖拽声与野兽般的低吼，紧迫感瞬间拉满。他靠在冰凉的瓷砖墙壁上，脑海中飞速检索着记忆——
十分钟前，他还在公司通宵加班，突然弹出的论坛警告将他强制拉入了这个未知的异世界。
门外的脚步声逐渐逼近，门把手开始剧烈颤抖。李林屏住呼吸，轻手轻脚地跃上通风管道，顺着狭窄的通道向安全区爬去。
离开危险环境后，他来到了废弃的避难所，戴上了闪烁微光的拟真游戏头盔，眼前展开了未知的探索界面……

第2章避难所的微光
头盔内部亮起淡蓝色的HUD界面，冰冷的机械播报声在耳边回荡：
“欢迎连接【矩阵方舟】，生存者编号9527，生命体征稳定，当前所处区域：废墟底层避难所。”
李林环顾四周，房间四角分布着简易的补给箱和一张行军床。
他走上前打开补给箱，里面静静躺着三管高能营养膏、一把战术多功能折叠刀，以及一份泛黄的避难所日志。
翻开日志第一页，上面用凌乱的字迹写着：“千万不要在午夜打开通风闸门，它们不是循着气味来的，它们能听见心跳……”

第三章降临异界
李林深吸一口气，推开避难所厚重的合金闸门，外面的世界映入眼帘。
狂风呼啸，红色的沙尘在苍穹下飞扬，远方隐约矗立着巨型废弃机械骨架……

第4章
李林小心翼翼地穿过废墟残垣，这一章正文在没有单独副标题的情况下依然被完整识别并规范导入。

第十一章 迷雾尽头的真相
数周的艰难求生与探索之后，李林终于穿过重重封锁，踏上了核心控制塔的最高观景台。
狂风呼啸，常年笼罩在天际的灰色辐射迷雾在这一刻被拂晓的强风撕开一道裂口。
朝阳破晓，金红色的光芒穿透云层，洒向大地。
李林瞳孔骤然收缩——在大地的尽头，矗立着的并非想象中的蛮荒异界，而是一座横跨数十公里的泰坦级星际殖民舰残骸！
“原来……我们从来就没有离开过故土。”
他握紧了手中的微光晶体，深吸一口气，迈向了控制塔中央的终极控制台。

第十二章
李林缓缓走入控制室，将晶体插入中枢凹槽，古老的星舰核心低沉嗡鸣，整座主控台投射出浩瀚的星系全息星图……`;

function parseImportedNovelBody(text: string): ParsedBodyChapter[] {
  if (!text || !text.trim()) return [];

  const normalizedText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Match chapter headers strictly within a single line:
  // Format 1 (Explicit Title with space): "第x章 标题" or "第x章: 标题" or "第x章：标题"
  // Format 2 (Explicit Title WITHOUT space): "第x章标题名" (如 "第1章空降异世界"、"第一章降临")
  // Format 3 (Chapter Number Only, strictly No Title): "第x章"
  // Format 4 (Brackets / Prefixes): "【第x章】标题名" / "【第x章标题名】" / "Chapter x Title" / "序章 标题名" / "序章标题名"
  const chapterHeaderRegex = /(?:^|\n)[ \t]*((?:[【\[]?第\s*([0-9０-９]+|[一二三四五六七八九十百千万零〇两]+)\s*([章回节集话])[】\]]?|Chapter\s*([0-9０-９]+)|[【\[]?(?:序章|前言|楔子|尾声|番外(?:篇)?|后记)[】\]]?)(?:[ \t\u3000\u00A0]*[:：\-—]?[ \t\u3000\u00A0]*([^\n\r]*))?)[ \t\u3000\u00A0]*(?=\n|$)/gi;

  const matches: { 
    startIndex: number; 
    lineEnd: number; 
    fullHeader: string; 
    numStr?: string; 
    unit?: string;
    subTitle: string; 
    hasExplicitTitle: boolean;
  }[] = [];
  let match: RegExpExecArray | null;

  while ((match = chapterHeaderRegex.exec(normalizedText)) !== null) {
    const fullHeader = match[1].trim();
    // Anti-false-positive check: If the matched line is too long (> 70 chars) or ends with full stop 。, it's body text, not a chapter header
    if (fullHeader.length > 70 || fullHeader.endsWith('。') || fullHeader.endsWith('；')) {
      continue;
    }

    const leadingOffset = match[0].indexOf(match[1]);
    const startIndex = match.index + (leadingOffset >= 0 ? leadingOffset : 0);
    const lineEnd = match.index + match[0].length;
    const numStr = match[2] || match[4];
    const unit = match[3] || '章';

    // Subtitle extraction: clean leading colons/dashes/spaces and trailing brackets
    let subTitle = match[5] ? match[5].trim() : '';
    subTitle = subTitle.replace(/^[:：\-—\s]+/, '').replace(/[】\]]+$/, '').trim();
    const hasExplicitTitle = subTitle.length > 0;

    matches.push({
      startIndex,
      lineEnd,
      fullHeader,
      numStr,
      unit,
      subTitle,
      hasExplicitTitle
    });
  }

  // Secondary pass: if no standard chapter headers found, check for pure numbered titles (e.g., "1. 标题" or "1、标题")
  if (matches.length === 0) {
    const numberedRegex = /(?:^|\n)[ \t]*(([0-9０-９]{1,4})[.、\s]+([^\n\r]+))[ \t\u3000\u00A0]*(?=\n|$)/gi;
    while ((match = numberedRegex.exec(normalizedText)) !== null) {
      const fullHeader = match[1].trim();
      if (fullHeader.length > 70 || fullHeader.endsWith('。') || fullHeader.endsWith('；')) continue;
      const leadingOffset = match[0].indexOf(match[1]);
      const startIndex = match.index + (leadingOffset >= 0 ? leadingOffset : 0);
      const lineEnd = match.index + match[0].length;
      const numStr = match[2];
      const subTitle = (match[3] || '').trim();
      matches.push({
        startIndex,
        lineEnd,
        fullHeader,
        numStr,
        unit: '章',
        subTitle,
        hasExplicitTitle: subTitle.length > 0
      });
    }
  }

  const results: ParsedBodyChapter[] = [];

  if (matches.length > 0) {
    for (let i = 0; i < matches.length; i++) {
      const current = matches[i];
      const next = matches[i + 1];

      let chapterNum: number | null = null;
      if (current.numStr) {
        chapterNum = parseChineseNumber(current.numStr);
      } else if (/^(?:[【\[]?(?:序章|前言|楔子))/i.test(current.fullHeader)) {
        chapterNum = 0;
      }
      if (chapterNum === null) {
        chapterNum = i + 1;
      }

      const contentStart = current.lineEnd;
      const contentEnd = next ? next.startIndex : normalizedText.length;
      const chapterContent = normalizedText.slice(contentStart, contentEnd).trim();

      // Convert Chinese numerals in title to Arabic numerals:
      // - "第十一章 标题" -> "第11章 标题"
      // - "第十一章标题" (无空格紧凑格式) -> "第11章 标题"
      // - "第十一章" (无标题) -> "第11章"
      let standardizedTitle = '';
      if (/^(?:[【\[]?(?:序章|前言|楔子|尾声|番外(?:篇)?|后记))/i.test(current.fullHeader)) {
        const prefixMatch = current.fullHeader.match(/^(?:[【\[]?(序章|前言|楔子|尾声|番外(?:篇)?|后记)[】\]]?)/i);
        const prefix = prefixMatch ? prefixMatch[1] : '序章';
        standardizedTitle = current.hasExplicitTitle && current.subTitle ? `${prefix} ${current.subTitle}` : prefix;
      } else {
        const unit = current.unit || '章';
        standardizedTitle = current.hasExplicitTitle && current.subTitle 
          ? `第${chapterNum}${unit} ${current.subTitle}` 
          : `第${chapterNum}${unit}`;
      }

      results.push({
        chapterNum,
        rawHeader: current.fullHeader,
        title: standardizedTitle,
        subTitle: current.subTitle,
        hasExplicitTitle: current.hasExplicitTitle,
        content: chapterContent,
        wordCount: chapterContent.replace(/\s+/g, '').length
      });
    }
    return results;
  }

  // Fallback if no header was found: treat as single chapter without chopping off the first paragraph
  const singleContent = normalizedText.trim();
  if (singleContent.length > 0) {
    results.push({
      chapterNum: 1,
      rawHeader: '第1章',
      title: '第1章',
      subTitle: '',
      hasExplicitTitle: false,
      content: singleContent,
      wordCount: singleContent.replace(/\s+/g, '').length
    });
    return results;
  }

  return [];
}

function Editor() {
  const { bookId } = useParams();
  const navigate = useNavigate();

  // Synchronized AI Custom Models State
  const [activeModelId, setActiveModelId] = useState(() => {
    return localStorage.getItem('novelist_active_model_id') || 'gemini-3.5-flash';
  });

  const [customModels, setCustomModels] = useState<any[]>(() => {
    const saved = localStorage.getItem('novelist_custom_models');
    let parsedModels: any[] = [];
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) parsedModels = parsed;
      } catch (e) {}
    }
    // 仅在首次无本地存储时初始化默认模型
    if (!saved || parsedModels.length === 0) {
      parsedModels = [
        {
          id: 'gemini-3.5-flash',
          name: '系统内置 Gemini 3.5 Flash',
          provider: 'gemini',
          modelName: 'gemini-3.5-flash',
          apiKey: '',
          remainingTokens: 20,
        },
        {
          id: 'deepseek-v4-flash',
          name: 'DeepSeek v4 Flash (常备)',
          provider: 'deepseek',
          modelName: 'deepseek-v4-flash',
          apiKey: 'sk-54d86caf02994562a6ac7dff6d15babd',
          baseUrl: 'https://api.deepseek.com',
          remainingTokens: 100000000,
        }
      ];
    }
    return parsedModels;
  });

  const activeModel = customModels.find(m => m.id === activeModelId) || {
    id: 'gemini-3.5-flash',
    name: '系统内置 Gemini 3.5 Flash',
    provider: 'gemini',
    modelName: 'gemini-3.5-flash',
    apiKey: '',
    remainingTokens: 20
  };

  const deductQuota = (tokensUsed: number) => {
    setCustomModels(prev => {
      const updated = prev.map(m => {
        if (m.id === activeModelId) {
          const remaining = m.id === 'gemini-3.5-flash'
            ? Math.max(0, (m.remainingTokens ?? 20) - 1)
            : Math.max(0, (m.remainingTokens ?? 1000000) - tokensUsed);
          return { ...m, remainingTokens: remaining };
        }
        return m;
      });
      safeLocalStorageSet('novelist_custom_models', JSON.stringify(updated));
      return updated;
    });
  };

  const [book, setBook] = useState<Book | null>(null);
  const [activeTab, setActiveTab] = useState<'constitution' | 'outline' | 'body'>('constitution');
  const [outlineType, setOutlineType] = useState<'grand' | 'macro' | 'volume' | 'segment' | 'chapter' | 'future' | 'draft'>('chapter');
  const [generalOutlineMode, setGeneralOutlineMode] = useState<'main' | 'sub'>('main');
  const [volumeOutlineMode, setVolumeOutlineMode] = useState<'main' | 'sub'>('main');
  const [activeVolumeId, setActiveVolumeId] = useState<string | null>(null);
  const [generatingConnectionNoteId, setGeneratingConnectionNoteId] = useState<string | null>(null);

  // --- Future Outline Dimension Handlers ---
  const handleAddFutureOutline = () => {
    if (!book) return;
    const currentList = book.futureOutlines || [];
    const nextOrder = currentList.length + 1;
    const newItem: FutureOutlineItem = {
      id: `fut_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      order: nextOrder,
      type: '后续剧情',
      targetChapterScope: '',
      summary: '',
      scene: '',
      connectionNote: ''
    };
    const updated = [...currentList, newItem];
    updateBook({ futureOutlines: updated });
  };

  const handleUpdateFutureOutline = (id: string, updates: Partial<FutureOutlineItem>) => {
    if (!book) return;
    const currentList = book.futureOutlines || [];
    const updated = currentList.map(item => item.id === id ? { ...item, ...updates } : item);
    updateBook({ futureOutlines: updated });
  };

  const handleDeleteFutureOutline = (id: string) => {
    if (!book) return;
    const currentList = book.futureOutlines || [];
    const filtered = currentList.filter(item => item.id !== id);
    const reordered = filtered.map((item, idx) => ({ ...item, order: idx + 1 }));
    updateBook({ futureOutlines: reordered });
  };

  const handleMoveFutureOutline = (id: string, direction: 'up' | 'down') => {
    if (!book) return;
    const currentList = [...(book.futureOutlines || [])];
    const index = currentList.findIndex(item => item.id === id);
    if (index === -1) return;
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === currentList.length - 1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const temp = currentList[index];
    currentList[index] = currentList[targetIndex];
    currentList[targetIndex] = temp;

    const reordered = currentList.map((item, idx) => ({ ...item, order: idx + 1 }));
    updateBook({ futureOutlines: reordered });
  };

  const handleGenerateFutureConnectionNote = async (item: FutureOutlineItem) => {
    if (!book) return;
    if (!item.scene.trim() && !item.summary.trim()) {
      alert("请先填写后续场景或概括内容，以便AI为您生成针对性的连接说明！");
      return;
    }

    setGeneratingConnectionNoteId(item.id);
    try {
      const activeModel = customModels.find(m => m.id === activeModelId) || {
        id: 'gemini-3.5-flash',
        provider: 'gemini',
        modelName: 'gemini-3.5-flash',
        apiKey: '',
      };

      const currentChapterCount = (book.chapters || []).length;
      const progressInfo = currentChapterCount > 0 
        ? `目前全书已有 ${currentChapterCount} 章（已写到第 ${currentChapterCount} 章）`
        : '目前全书刚开始构思，尚未正式撰写章节';

      const storySummary = generateStorySummaryText(book);

      const payload = {
        bookTitle: book.title || '未命名作品',
        currentProgressInfo: progressInfo,
        storySummary,
        futureItem: item,
        modelConfig: activeModel
      };

      const res = await fetch('/api/ai/generate-future-connection-note', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || '生成连接说明失败');
      }

      const data = await res.json();
      if (data.connectionNote) {
        handleUpdateFutureOutline(item.id, { connectionNote: data.connectionNote });
        deductQuota(data.connectionNote.length || 500);
      }
    } catch (err: any) {
      console.error('Error generating future connection note:', err);
      alert(`生成连接说明失败：\n${err.message || err}`);
    } finally {
      setGeneratingConnectionNoteId(null);
    }
  };

  // --- Custom Outline Long Press Insertion State & Helpers ---
  const [insertModal, setInsertModal] = useState<{
    isOpen: boolean;
    type: 'grand' | 'macro' | 'volume' | 'segment' | 'chapter';
    activeVolumeId?: string | null;
  } | null>(null);

  const longPressTimeoutRef = useRef<any>(null);
  const isButtonLongPressedRef = useRef(false);

  // 格式化总纲标题 (每3个大纲/18卷/1620章一总纲: 1～1620, 1621～3240...)
  const formatGrandTitle = (order: number, existingTitle?: string): string => {
    const start = (order - 1) * 1620 + 1;
    const end = order * 1620;
    const range = `${start}～${end}`;
    if (!existingTitle) return `第${range}章`;
    const match = existingTitle.match(/^(?:第?\s*\d+\s*[~～-]\s*\d+\s*章?|第?\s*[一二三四五六七八九十百千\d]+\s*[总篇部纲]+)?\s*[:：\-—]?\s*(.*)$/);
    const subTitle = match && match[1] ? match[1].trim() : '';
    if (subTitle && subTitle !== '未命名' && !subTitle.match(/^\d+[~～-]\d+$/)) {
      return `第${range}章：${subTitle}`;
    }
    return `第${range}章`;
  };

  // 格式化大纲标题 (每6卷/540章一大纲: 1～540, 541～1080, 1081～1620...)
  const formatMacroTitle = (order: number, existingTitle?: string): string => {
    const start = (order - 1) * 540 + 1;
    const end = order * 540;
    const range = `${start}～${end}`;
    if (!existingTitle) return `第${range}章`;
    const match = existingTitle.match(/^(?:第?\s*\d+\s*[~～-]\s*\d+\s*章?|第?\s*[一二三四五六七八九十百千\d]+\s*[大篇篇章部纲]+)?\s*[:：\-—]?\s*(.*)$/);
    const subTitle = match && match[1] ? match[1].trim() : '';
    if (subTitle && subTitle !== '未命名' && !subTitle.match(/^\d+[~～-]\d+$/)) {
      return `第${range}章：${subTitle}`;
    }
    return `第${range}章`;
  };

  // 格式化卷纲标题 (每90章一卷: 1～90, 91～180, 181～270...)
  const formatVolumeTitle = (order: number, existingTitle?: string): string => {
    const start = (order - 1) * 90 + 1;
    const end = order * 90;
    const range = `${start}～${end}`;
    if (!existingTitle) return `第${range}章`;
    const match = existingTitle.match(/^(?:第?\s*\d+\s*[~～-]\s*\d+\s*章?|第?\s*[一二三四五六七八九十百千\d]+\s*卷)?\s*[:：\-—]?\s*(.*)$/);
    const subTitle = match && match[1] ? match[1].trim() : '';
    if (subTitle && subTitle !== '未命名' && !subTitle.match(/^\d+[~～-]\d+$/)) {
      return `第${range}章：${subTitle}`;
    }
    return `第${range}章`;
  };

  // 格式化段纲标题 (每15章一段: 1～15, 16～30, 31～45...)
  const formatSegmentTitle = (order: number, existingTitle?: string): string => {
    const start = (order - 1) * 15 + 1;
    const end = order * 15;
    const range = `${start}～${end}`;
    if (!existingTitle) return `第${range}章`;
    const match = existingTitle.match(/^(?:第?\s*\d+\s*[~～-]\s*\d+\s*章?|第?\s*[一二三四五六七八九十百千\d]+\s*段)?\s*[:：\-—]?\s*(.*)$/);
    const subTitle = match && match[1] ? match[1].trim() : '';
    if (subTitle && subTitle !== '未命名' && !subTitle.match(/^\d+[~～-]\d+$/)) {
      return `第${range}章：${subTitle}`;
    }
    return `第${range}章`;
  };

  const arabicToChinese = (num: number): string => {
    if (num === 0) return '零';
    const chnNumChar = ["零","一","二","三","四","五","六","七","八","九"];
    const chnUnitChar = ["","十","百","千"];
    let strIns = '';
    let chnStr = '';
    let unitPos = 0;
    let zero = true;
    let temp = num;
    while(temp > 0){
      let v = temp % 10;
      if(v === 0){
        if(!zero){
          zero = true;
          chnStr = chnNumChar[v] + chnStr;
        }
      }else{
        zero = false;
        strIns = chnNumChar[v] + chnUnitChar[unitPos];
        chnStr = strIns + chnStr;
      }
      unitPos++;
      temp = Math.floor(temp / 10);
    }
    if (chnStr.startsWith('一十')) {
      chnStr = chnStr.substring(1);
    }
    return chnStr;
  };

  const handleOutlineButtonPressStart = (type: 'grand' | 'macro' | 'volume' | 'segment' | 'chapter', activeVolId?: string | null) => {
    isButtonLongPressedRef.current = false;
    longPressTimeoutRef.current = setTimeout(() => {
      isButtonLongPressedRef.current = true;
      setInsertModal({
        isOpen: true,
        type,
        activeVolumeId: activeVolId || null
      });
    }, 600);
  };

  const handleOutlineButtonPressEnd = () => {
    if (longPressTimeoutRef.current) {
      clearTimeout(longPressTimeoutRef.current);
      longPressTimeoutRef.current = null;
    }
  };

  const handleOutlineButtonShortClick = (
    type: 'grand' | 'macro' | 'volume' | 'segment' | 'chapter', 
    defaultCallback: () => void
  ) => {
    if (isButtonLongPressedRef.current) {
      isButtonLongPressedRef.current = false;
      return;
    }
    defaultCallback();
  };

  const handleInsertOutlineItem = (insertIndex: number) => {
    if (!book || !insertModal) return;
    const { type } = insertModal;

    if (type === 'grand') {
      const currentG = book.grandOutlines || [];
      const nextOrder = insertIndex + 1;
      const defaultTitle = formatGrandTitle(nextOrder);
      const newG: GrandOutline = {
        id: 'go_' + Date.now(),
        title: defaultTitle,
        outline: '',
        order: nextOrder
      };
      const newGrandList = [
        ...currentG.slice(0, insertIndex),
        newG,
        ...currentG.slice(insertIndex)
      ];
      const updatedGrand = newGrandList.map((g, idx) => ({
        ...g,
        order: idx + 1,
        title: formatGrandTitle(idx + 1, g.title)
      }));
      updateBook({ grandOutlines: updatedGrand });

    } else if (type === 'macro') {
      const currentM = book.macroOutlines || [];
      const nextOrder = insertIndex + 1;
      const defaultTitle = formatMacroTitle(nextOrder);
      const newM: MacroOutline = {
        id: 'mo_' + Date.now(),
        title: defaultTitle,
        outline: '',
        order: nextOrder
      };
      const newMacroList = [
        ...currentM.slice(0, insertIndex),
        newM,
        ...currentM.slice(insertIndex)
      ];
      const updatedMacro = newMacroList.map((m, idx) => ({
        ...m,
        order: idx + 1,
        title: formatMacroTitle(idx + 1, m.title)
      }));
      updateBook({ macroOutlines: updatedMacro });

    } else if (type === 'volume') {
      const currentV = book.volumes || [];
      const nextOrder = insertIndex + 1;
      const defaultTitle = formatVolumeTitle(nextOrder);
        
      const newV: Volume = {
        id: 'vol_' + Date.now(),
        title: defaultTitle,
        outline: '',
        order: nextOrder
      };

      const newVolumesList = [
        ...currentV.slice(0, insertIndex),
        newV,
        ...currentV.slice(insertIndex)
      ];

      const updatedVolumes = newVolumesList.map((v, idx) => ({
        ...v,
        order: idx + 1,
        title: formatVolumeTitle(idx + 1, v.title)
      }));

      updateBook({ volumes: updatedVolumes });

    } else if (type === 'segment') {
      const currentVS = book.volumeSegments || [];
      const nextOrder = insertIndex + 1;
      const defaultTitle = formatSegmentTitle(nextOrder);

      const newVS: VolumeSegment = {
        id: 'vs_' + Date.now(),
        title: defaultTitle,
        outline: '',
        order: nextOrder
      };

      const newSegmentsList = [
        ...currentVS.slice(0, insertIndex),
        newVS,
        ...currentVS.slice(insertIndex)
      ];

      const updatedSegments = newSegmentsList.map((vs, idx) => ({
        ...vs,
        order: idx + 1,
        title: formatSegmentTitle(idx + 1, vs.title)
      }));

      updateBook({ volumeSegments: updatedSegments });

    } else if (type === 'chapter') {
      const currentCh = book.chapters || [];
      const isChineseStyle = currentCh.some(ch => ch.title.match(/^第\s*[一二三四五六七八九十百千]+\s*章/));
      
      const nextOrder = insertIndex + 1;
      const defaultTitle = isChineseStyle
        ? `第${arabicToChinese(nextOrder)}章：未命名`
        : `第${nextOrder}章：未命名`;

      const newCh: Chapter = {
        id: Date.now().toString(),
        title: defaultTitle,
        outline: '',
        content: '',
        order: nextOrder
      };

      const newChaptersList = [
        ...currentCh.slice(0, insertIndex),
        newCh,
        ...currentCh.slice(insertIndex)
      ];

      const updatedChapters = newChaptersList.map((ch, idx) => {
        const order = idx + 1;
        let title = ch.title;

        const matchArabic = title.match(/^第\s*(\d+)\s*章/);
        if (matchArabic) {
          title = title.replace(/^第\s*(\d+)\s*章/, `第${order}章`);
        } else {
          const matchChinese = title.match(/^第\s*([一二三四五六七八九十百千]+)\s*章/);
          if (matchChinese) {
            title = title.replace(/^第\s*([一二三四五六七八九十百千]+)\s*章/, `第${arabicToChinese(order)}章`);
          }
        }

        return {
          ...ch,
          order,
          title
        };
      });

      updateBook({ chapters: updatedChapters });
      
      if (currentChapterIndex >= insertIndex) {
        setCurrentChapterIndex(currentChapterIndex + 1);
      }
    }

    setInsertModal(null);
  };

  // --- 在两个章纲文本框之间插入新章节，并将后续章节号自动顺延后移 ---
  const handleInsertChapterBetween = (idx: number) => {
    if (!book) return;
    const currentCh = book.chapters || [];
    if (idx < 0 || idx >= currentCh.length) return;

    const insertIndex = idx + 1;
    const nextOrder = insertIndex + 1;

    const isChineseStyle = currentCh.some(ch => ch.title && ch.title.match(/^第\s*[一二三四五六七八九十百千]+\s*[章回]/));
    const usesColon = currentCh.some(ch => ch.title && ch.title.match(/^第\s*[0-9一二三四五六七八九十百千]+\s*[章回][：:]/));
    const usesHui = currentCh.some(ch => ch.title && ch.title.match(/^第\s*[0-9一二三四五六七八九十百千]+\s*回/));
    const unitChar = usesHui ? '回' : '章';

    let defaultTitle = '';
    if (isChineseStyle) {
      defaultTitle = usesColon
        ? `第${arabicToChinese(nextOrder)}${unitChar}：未命名`
        : `第${arabicToChinese(nextOrder)}${unitChar} 未命名`;
    } else {
      defaultTitle = usesColon
        ? `第${nextOrder}${unitChar}：未命名`
        : `第${nextOrder}${unitChar} 未命名`;
    }

    const newChapterId = 'ch_' + Date.now().toString() + '_' + Math.random().toString(36).slice(2, 7);
    const newCh: Chapter = {
      id: newChapterId,
      title: defaultTitle,
      outline: '',
      plainOutline: '',
      structuredOutline: '',
      content: '', // 对应的正文为空白
      order: nextOrder
    };

    const newChaptersList = [
      ...currentCh.slice(0, insertIndex),
      newCh,
      ...currentCh.slice(insertIndex)
    ];

    const updatedChapters = newChaptersList.map((ch, i) => {
      const order = i + 1;
      if (i < insertIndex) {
        return {
          ...ch,
          order
        };
      }
      if (i === insertIndex) {
        return {
          ...ch,
          order,
          title: defaultTitle
        };
      }

      let updatedTitle = ch.title;
      const matchArabic = updatedTitle.match(/^第\s*(\d+)\s*([章回])/);
      if (matchArabic) {
        const char = matchArabic[2];
        updatedTitle = updatedTitle.replace(/^第\s*\d+\s*[章回]/, `第${order}${char}`);
      } else {
        const matchChinese = updatedTitle.match(/^第\s*([一二三四五六七八九十百千]+)\s*([章回])/);
        if (matchChinese) {
          const char = matchChinese[2];
          updatedTitle = updatedTitle.replace(/^第\s*[一二三四五六七八九十百千]+\s*[章回]/, `第${arabicToChinese(order)}${char}`);
        }
      }

      return {
        ...ch,
        order,
        title: updatedTitle
      };
    });

    updateBook({ chapters: updatedChapters });

    if (currentChapterIndex >= insertIndex) {
      setCurrentChapterIndex(currentChapterIndex + 1);
    }

    setTimeout(() => {
      const el = document.getElementById(`chapter-card-${newChapterId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
  };

  const [constitutionSubTab, setConstitutionSubTab] = useState<'charter' | 'outline' | 'settings_cards' | 'characters' | 'items' | 'plot' | 'writing_rules' | 'style_anchor' | 'reader_persona' | 'core_intention'>('charter');
  const [currentChapterIndex, setCurrentChapterIndex] = useState(0);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isPromptEditorOpen, setIsPromptEditorOpen] = useState(false);
  const [isContinuePromptEditorOpen, setIsContinuePromptEditorOpen] = useState(false);
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [assistantPendingPrompt, setAssistantPendingPrompt] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [isContinuingPreset, setIsContinuingPreset] = useState(false);
  const [editorFontSize, setEditorFontSize] = useState(18);
  const [optimizingMessage, setOptimizingMessage] = useState('AI大模型正在进行指标专项润色与重写，请稍候...');
  const [isOutlineAiLoading, setIsOutlineAiLoading] = useState(false);
  const [outlineAiInstruction, setOutlineAiInstruction] = useState('');

  const [isEditChapterOutlineModalOpen, setIsEditChapterOutlineModalOpen] = useState(false);
  const [editingChapterOutlineContent, setEditingChapterOutlineContent] = useState('');
  const [editingPreviousSummaryContent, setEditingPreviousSummaryContent] = useState('');
  const [editingChapterOutlineVersion, setEditingChapterOutlineVersion] = useState<'plain' | 'structured'>('plain');
  const [isGeneratingPreviousSummary, setIsGeneratingPreviousSummary] = useState(false);
  const [chapterOutlineViewModeMap, setChapterOutlineViewModeMap] = useState<Record<string, 'plain' | 'structured'>>({});
  const [isImportDocExampleModalOpen, setIsImportDocExampleModalOpen] = useState(false);
  const [activeExampleDocTab, setActiveExampleDocTab] = useState<'outline' | 'json'>('outline');

  const editorTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editorTextareaRef.current) {
      editorTextareaRef.current.style.height = 'auto';
      editorTextareaRef.current.style.height = `${Math.max(500, editorTextareaRef.current.scrollHeight)}px`;
    }
  }, [book?.chapters[currentChapterIndex]?.content, currentChapterIndex, editorFontSize, activeTab]);

  const handleGoNextChapter = () => {
    if (!book) return;
    if (currentChapterIndex < book.chapters.length - 1) {
      setCurrentChapterIndex(currentChapterIndex + 1);
    } else {
      const nextOrder = book.chapters.length + 1;
      const isChineseStyle = book.chapters.some(ch => ch.title && ch.title.match(/^第\s*[一二三四五六七八九十百千]+\s*章/));
      const defaultTitle = isChineseStyle
        ? `第${arabicToChinese(nextOrder)}章：未命名`
        : `第${nextOrder}章：未命名`;
      const newChapter: Chapter = {
        id: Date.now().toString(),
        title: defaultTitle,
        outline: '',
        content: '',
        order: nextOrder
      };
      updateBook({ chapters: [...book.chapters, newChapter] });
      setCurrentChapterIndex(book.chapters.length);
    }
  };

  const [showReviewPanel, setShowReviewPanel] = useState(false);
  const [reviewChapter, setReviewChapter] = useState<{
    title: string;
    outline: string;
    content: string;
    targetChapterOrder: number;
    isEditingLatestEmpty: boolean;
    thoughtsLog?: string;
    selfCheckPassed?: boolean;
    selfCheckReason?: string;
    optimizedRules?: {
      outlineRules: string;
      bodyRules: string;
    };
    evolvedBook?: Book;
  } | null>(null);
  const [bookSnapshotBeforeXuxie, setBookSnapshotBeforeXuxie] = useState<Book | null>(null);
  const [showCancelConfirmModal, setShowCancelConfirmModal] = useState(false);

  // AI Custom and Switching Models Configuration for Editor
  const [showModelModal, setShowModelModal] = useState(false);
  const [modelSuccessMsg, setModelSuccessMsg] = useState<string | null>(null);
  const [modelErrorMsg, setModelErrorMsg] = useState<string | null>(null);

  const handleDeleteModel = (modelId: string, modelName: string) => {
    let nextFallbackId = 'gemini-3.5-flash';
    setCustomModels(prev => {
      const updated = prev.filter(x => x.id !== modelId);
      const finalModels = updated.length > 0 ? updated : [
        {
          id: 'gemini-3.5-flash',
          name: '系统内置 Gemini 3.5 Flash',
          provider: 'gemini',
          modelName: 'gemini-3.5-flash',
          apiKey: '',
          remainingTokens: 20,
        }
      ];
      safeLocalStorageSet('novelist_custom_models', JSON.stringify(finalModels));
      nextFallbackId = finalModels[0].id;
      return finalModels;
    });

    setActiveModelId(currentActiveId => {
      if (currentActiveId === modelId) {
        safeLocalStorageSet('novelist_active_model_id', nextFallbackId);
        return nextFallbackId;
      }
      return currentActiveId;
    });

    setModelSuccessMsg(`已成功删除模型《${modelName}》`);
    setModelErrorMsg(null);
    showUndoToast(`已成功删除模型《${modelName}》`);
    setTimeout(() => {
      setModelSuccessMsg(null);
    }, 2500);
  };

  const [newModelProvider, setNewModelProvider] = useState<'gemini' | 'openai' | 'deepseek' | 'custom'>('deepseek');
  const [newModelName, setNewModelName] = useState('');
  const [newModelIdentifier, setNewModelIdentifier] = useState('gpt-4o-mini');
  const [newModelApiKey, setNewModelApiKey] = useState('');
  const [newModelBaseUrl, setNewModelBaseUrl] = useState('');
  const [newModelRemainingTokens, setNewModelRemainingTokens] = useState<number>(1000000);
  const [editingModelId, setEditingModelId] = useState<string | null>(null);

  const handleSelectActiveModel = (model: any) => {
    setActiveModelId(model.id);
    safeLocalStorageSet('novelist_active_model_id', model.id);
    setModelSuccessMsg(`已成功切换为使用模型《${model.name}》！`);
    showUndoToast(`已切换为模型《${model.name}》`);
    setTimeout(() => {
      setModelSuccessMsg(null);
    }, 2500);
  };

  const startEditModel = (model: any) => {
    setEditingModelId(model.id);
    setNewModelProvider(model.provider || 'deepseek');
    setNewModelName(model.name || '');
    setNewModelIdentifier(model.modelName || '');
    setNewModelApiKey(model.apiKey || '');
    setNewModelBaseUrl(model.baseUrl || '');
    setNewModelRemainingTokens(model.remainingTokens ?? 1000000);
    setModelErrorMsg(null);
    setModelSuccessMsg(`已进入模型《${model.name}》的配置界面，重新编辑后点击「保存修改」即可生效`);
    showUndoToast(`正在编辑模型《${model.name}》`);
    setTimeout(() => {
      const el = document.getElementById('editor-model-form-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 100);
  };

  const cancelEditModel = () => {
    setEditingModelId(null);
    setNewModelName('');
    setNewModelApiKey('');
    setNewModelBaseUrl('');
    setNewModelRemainingTokens(1000000);
    setModelErrorMsg(null);
  };

  const handleSaveEditedModel = () => {
    if (!editingModelId) return;
    if (!newModelName.trim()) {
      setModelErrorMsg("请输入模型别名！");
      setTimeout(() => setModelErrorMsg(null), 3000);
      return;
    }
    if (!newModelApiKey.trim() && newModelProvider !== 'gemini') {
      setModelErrorMsg("请输入 API Key 秘钥！");
      setTimeout(() => setModelErrorMsg(null), 3000);
      return;
    }
    if (newModelApiKey.trim() && /[^\x00-\x7F]/.test(newModelApiKey.trim())) {
      setModelErrorMsg("⚠️ API Key 包含中文或非法字符，请填入纯英文/数字格式密钥！");
      setTimeout(() => setModelErrorMsg(null), 4000);
      return;
    }

    const savedName = newModelName.trim();
    setCustomModels(prev => {
      const updated = prev.map(m => {
        if (m.id === editingModelId) {
          return {
            ...m,
            name: savedName,
            provider: newModelProvider,
            modelName: newModelIdentifier.trim(),
            apiKey: newModelApiKey.trim(),
            baseUrl: newModelBaseUrl.trim() || undefined,
            remainingTokens: newModelRemainingTokens || m.remainingTokens || 1000000
          };
        }
        return m;
      });
      safeLocalStorageSet('novelist_custom_models', JSON.stringify(updated));
      return updated;
    });

    setEditingModelId(null);
    setNewModelName('');
    setNewModelApiKey('');
    setNewModelBaseUrl('');
    setNewModelRemainingTokens(1000000);
    setModelErrorMsg(null);
    setModelSuccessMsg(`已成功保存对模型《${savedName}》的修改！`);
    showUndoToast(`已成功保存模型《${savedName}》配置`);
    setTimeout(() => setModelSuccessMsg(null), 3000);
  };

  const handleAddModel = () => {
    if (!newModelName.trim()) {
      setModelErrorMsg("请输入模型别名！");
      setTimeout(() => setModelErrorMsg(null), 3000);
      return;
    }
    if (!newModelApiKey.trim()) {
      setModelErrorMsg("请输入 API Key 秘钥！");
      setTimeout(() => setModelErrorMsg(null), 3000);
      return;
    }
    if (/[^\x00-\x7F]/.test(newModelApiKey.trim())) {
      setModelErrorMsg("⚠️ API Key 包含中文或非法字符，请填入纯英文/数字格式密钥！");
      setTimeout(() => setModelErrorMsg(null), 4000);
      return;
    }

    const modelId = `custom_${Date.now()}`;
    const newModel = {
      id: modelId,
      name: newModelName.trim(),
      provider: newModelProvider,
      modelName: newModelIdentifier.trim(),
      apiKey: newModelApiKey.trim(),
      baseUrl: newModelBaseUrl.trim() || undefined,
      remainingTokens: newModelRemainingTokens || 1000000
    };

    setCustomModels(prev => {
      const updated = [...prev, newModel];
      safeLocalStorageSet('novelist_custom_models', JSON.stringify(updated));
      return updated;
    });
    setActiveModelId(modelId);
    safeLocalStorageSet('novelist_active_model_id', modelId);
    
    // Clear fields
    setNewModelName('');
    setNewModelApiKey('');
    setNewModelBaseUrl('');
    setNewModelRemainingTokens(1000000);
    setModelErrorMsg(null);
    setModelSuccessMsg(`已成功添加模型《${newModel.name}》，并已自动切换为当前激活模型！`);
    showUndoToast(`已添加模型《${newModel.name}》`);
    setTimeout(() => setModelSuccessMsg(null), 3000);
  };

  useEffect(() => {
    safeLocalStorageSet('novelist_active_model_id', activeModelId);
  }, [activeModelId]);

  useEffect(() => {
    safeLocalStorageSet('novelist_custom_models', JSON.stringify(customModels));
  }, [customModels]);
  const [userSuggestion, setUserSuggestion] = useState('');
  const [isReviewSubmitting, setIsReviewSubmitting] = useState(false);

  const [refinePrompt, setRefinePrompt] = useState(() => {
    return localStorage.getItem(`novelist_refine_prompt_${bookId || 'global'}`) || DEFAULT_REFINE_PROMPT;
  });
  const [resizeExpandPrompt, setResizeExpandPrompt] = useState(() => {
    return localStorage.getItem(`novelist_resize_expand_prompt_${bookId || 'global'}`) || DEFAULT_EXPAND_PROMPT;
  });
  const [resizeShrinkPrompt, setResizeShrinkPrompt] = useState(() => {
    return localStorage.getItem(`novelist_resize_shrink_prompt_${bookId || 'global'}`) || DEFAULT_SHRINK_PROMPT;
  });

  useEffect(() => {
    safeLocalStorageSet(`novelist_refine_prompt_${bookId || 'global'}`, refinePrompt);
  }, [refinePrompt, bookId]);

  useEffect(() => {
    safeLocalStorageSet(`novelist_resize_expand_prompt_${bookId || 'global'}`, resizeExpandPrompt);
  }, [resizeExpandPrompt, bookId]);

  useEffect(() => {
    safeLocalStorageSet(`novelist_resize_shrink_prompt_${bookId || 'global'}`, resizeShrinkPrompt);
  }, [resizeShrinkPrompt, bookId]);

  const [auditPrompt, setAuditPrompt] = useState(() => {
    return localStorage.getItem(`novelist_audit_prompt_${bookId || 'global'}`) || DEFAULT_AUDIT_PROMPT;
  });

  useEffect(() => {
    safeLocalStorageSet(`novelist_audit_prompt_${bookId || 'global'}`, auditPrompt);
  }, [auditPrompt, bookId]);

  // 组件卸载时安全释放防熄屏锁
  useEffect(() => {
    return () => {
      screenWakeLockManager.disable();
    };
  }, []);

  // Content Audit ("安") States
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);
  const [isAuditPromptModalOpen, setIsAuditPromptModalOpen] = useState(false);
  const [auditProblems, setAuditProblems] = useState('');
  const [auditRevisedContent, setAuditRevisedContent] = useState('');
  const [isAuditLoading, setIsAuditLoading] = useState(false);
  const [isAuditFinished, setIsAuditFinished] = useState(false);
  const auditAbortController = useRef<AbortController | null>(null);

  // --- Generate Chapter Titles State & Handler ---
  const [isGenerateTitlesModalOpen, setIsGenerateTitlesModalOpen] = useState(false);

  const handleSaveGeneratedTitles = (updatedChapters: Chapter[]) => {
    if (!book) return;
    updateBook({ chapters: updatedChapters });
    alert("章节标题已更新并成功保存到全书！");
  };

  // --- Import Chapter Outlines State & Handler ---
  const [isImportChapterOutlineModalOpen, setIsImportChapterOutlineModalOpen] = useState(false);
  const [importChapterOutlineText, setImportChapterOutlineText] = useState('');

  const handleExecuteImportChapterOutlines = () => {
    if (!book) return;
    if (!importChapterOutlineText.trim()) {
      alert("请输入或粘贴需要导入的章纲文本！");
      return;
    }

    const parsedBlocks = parseImportedChapterOutlines(importChapterOutlineText);

    if (parsedBlocks.length === 0) {
      alert("未能识别到有效章节标题（如：第一章 或 第1章）。\n\n请确保您粘贴的文本中包含格式如“第一章”或“第1章”等标准的章节标题。");
      return;
    }

    let currentChapters = [...book.chapters];
    let updatedCount = 0;
    let createdCount = 0;

    parsedBlocks.forEach((block) => {
      let matchIndex = -1;

      if (block.chapterNum !== null) {
        // 1. Match by order number
        matchIndex = currentChapters.findIndex(ch => ch.order === block.chapterNum);

        // 2. Try parsing number from chapter title
        if (matchIndex === -1) {
          matchIndex = currentChapters.findIndex(ch => {
            const titleMatch = ch.title.match(/第\s*([0-9一二三四五六七八九十百千万]+)\s*章/);
            if (titleMatch) {
              const num = parseChineseNumber(titleMatch[1]);
              return num === block.chapterNum;
            }
            return false;
          });
        }
      }

      // 3. Try exact title match
      if (matchIndex === -1) {
        matchIndex = currentChapters.findIndex(ch => ch.title.trim() === block.title.trim());
      }

      if (matchIndex >= 0) {
        // Conflict! Overwrite existing chapter
        const existing = currentChapters[matchIndex];
        let newTitle = existing.title;

        if (block.title && block.title.trim().length > 0) {
          if (existing.title.includes('未命名') || block.title.trim().length > existing.title.trim().length) {
            newTitle = block.title.trim();
          }
        }

        currentChapters[matchIndex] = {
          ...existing,
          title: newTitle,
          outline: block.outline
        };
        updatedCount++;
      } else {
        // Create new chapter
        const nextOrder = block.chapterNum !== null ? block.chapterNum : currentChapters.length + 1;
        const newChapter: Chapter = {
          id: `ch_imp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          title: block.title.trim(),
          outline: block.outline,
          content: '',
          order: nextOrder
        };
        currentChapters.push(newChapter);
        createdCount++;
      }
    });

    // Sort chapters by order
    currentChapters.sort((a, b) => (a.order || 0) - (b.order || 0));

    // Normalize order sequence
    currentChapters = currentChapters.map((ch, idx) => ({
      ...ch,
      order: idx + 1
    }));

    updateBook({ chapters: currentChapters });
    setIsImportChapterOutlineModalOpen(false);
    setImportChapterOutlineText('');

    alert(`章纲导入完成！\n\n以导入内容更新/覆盖了 ${updatedCount} 章已有章纲，新增了 ${createdCount} 章新章纲。`);
  };

  // --- Import Novel Body State & Handlers ---
  const [isImportBodyModalOpen, setIsImportBodyModalOpen] = useState(false);
  const [importBodySourceTab, setImportBodySourceTab] = useState<'upload' | 'paste'>('upload');
  const [importBodyFileName, setImportBodyFileName] = useState<string>('');
  const [importBodyFileSize, setImportBodyFileSize] = useState<number>(0);
  const [importBodyText, setImportBodyText] = useState<string>('');
  const [importBodyMode, setImportBodyMode] = useState<'merge' | 'replace' | 'append'>('merge');
  const [parsedBodyChapters, setParsedBodyChapters] = useState<ParsedBodyChapter[]>([]);
  const [isReadingBodyFile, setIsReadingBodyFile] = useState(false);
  const [isDraggingBodyFile, setIsDraggingBodyFile] = useState(false);
  const bodyFileInputRef = useRef<HTMLInputElement>(null);

  // Bottom bar "正文" Tab Long Press Timer & State
  const bodyTabLongPressTimer = useRef<any>(null);
  const isBodyTabLongPressed = useRef(false);
  const [isBodyTabPressing, setIsBodyTabPressing] = useState(false);

  const startBodyTabLongPress = (e: any) => {
    if (e && 'button' in e && e.button !== 0) return;
    isBodyTabLongPressed.current = false;
    setIsBodyTabPressing(true);
    bodyTabLongPressTimer.current = setTimeout(() => {
      isBodyTabLongPressed.current = true;
      setIsBodyTabPressing(false);
      try {
        if (navigator && navigator.vibrate) {
          navigator.vibrate(60);
        }
      } catch (err) {}
      setIsImportBodyModalOpen(true);
    }, 500);
  };

  const endBodyTabLongPress = () => {
    if (bodyTabLongPressTimer.current) {
      clearTimeout(bodyTabLongPressTimer.current);
      bodyTabLongPressTimer.current = null;
    }
    setIsBodyTabPressing(false);
  };

  const handleBodyTabClick = () => {
    if (isBodyTabLongPressed.current) {
      isBodyTabLongPressed.current = false;
      return;
    }
    setActiveTab('body');
  };

  const handleProcessBodyFile = (file: File) => {
    if (!file) return;
    setIsReadingBodyFile(true);
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = (event.target?.result as string) || '';
      setImportBodyFileName(file.name);
      setImportBodyFileSize(file.size);
      setImportBodyText(text);
      const parsed = parseImportedNovelBody(text);
      setParsedBodyChapters(parsed);
      setIsReadingBodyFile(false);
    };
    reader.onerror = () => {
      alert("读取文件失败，请检查文件格式或权限。");
      setIsReadingBodyFile(false);
    };
    reader.readAsText(file, 'utf-8');
  };

  const triggerBodyFilePicker = () => {
    if (bodyFileInputRef.current) {
      bodyFileInputRef.current.value = '';
      bodyFileInputRef.current.click();
    }
  };

  const handleBodyFileInputChange = (e: any) => {
    const file = e.target.files?.[0];
    if (file) {
      handleProcessBodyFile(file);
    }
    // Reset so selecting the same file triggers change again
    if (e.target) {
      e.target.value = '';
    }
  };

  const handleBodyFileDrop = (e: any) => {
    e.preventDefault();
    setIsDraggingBodyFile(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleProcessBodyFile(file);
    }
  };

  const handlePasteBodyTextChange = (text: string) => {
    setImportBodyText(text);
    if (!importBodyFileName) {
      setImportBodyFileName('剪贴板粘贴文本');
    }
    const parsed = parseImportedNovelBody(text);
    setParsedBodyChapters(parsed);
  };

  const handleLoadBodyDemoText = () => {
    setImportBodyFileName('示例正文.txt');
    setImportBodyFileSize(STANDARD_IMPORT_BODY_DEMO_TEXT.length * 3);
    setImportBodyText(STANDARD_IMPORT_BODY_DEMO_TEXT);
    const parsed = parseImportedNovelBody(STANDARD_IMPORT_BODY_DEMO_TEXT);
    setParsedBodyChapters(parsed);
  };

  const handleExecuteImportBody = () => {
    if (!book) return;
    if (parsedBodyChapters.length === 0) {
      alert("暂无可导入的正文章节。请先选择上传正文文件，或切换到【直接粘贴文本】输入内容。");
      return;
    }

    let currentChapters = [...book.chapters];
    let updatedCount = 0;
    let createdCount = 0;

    if (importBodyMode === 'replace') {
      if (currentChapters.length > 0 && !confirm(`确定要用导入的 ${parsedBodyChapters.length} 个章节完全替换当前小说的所有已有章节吗？\n\n警告：当前小说的现有所有章节正文及大纲都将被替换。`)) {
        return;
      }
      const newChapters: Chapter[] = parsedBodyChapters.map((block, idx) => {
        const order = block.chapterNum !== null ? block.chapterNum : idx + 1;
        const title = block.title.trim() || `第${order}章`;
        return {
          id: `ch_imp_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
          title,
          outline: '',
          content: block.content,
          order
        };
      });
      newChapters.sort((a, b) => (a.order || 0) - (b.order || 0));
      updateBook({ chapters: newChapters });
      setCurrentChapterIndex(0);
      setIsImportBodyModalOpen(false);
      setActiveTab('body');
      alert(`正文替换导入成功！共导入 ${newChapters.length} 个章节。`);
      return;
    }

    if (importBodyMode === 'append') {
      const startOrder = currentChapters.length;
      parsedBodyChapters.forEach((block, idx) => {
        const order = startOrder + idx + 1;
        const title = block.hasExplicitTitle && block.subTitle
          ? `第${order}章 ${block.subTitle}`
          : `第${order}章`;
        const newChapter: Chapter = {
          id: `ch_imp_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
          title,
          outline: '',
          content: block.content,
          order
        };
        currentChapters.push(newChapter);
        createdCount++;
      });
      updateBook({ chapters: currentChapters });
      setCurrentChapterIndex(startOrder);
      setIsImportBodyModalOpen(false);
      setActiveTab('body');
      alert(`正文追加成功！已在末尾新增 ${createdCount} 个章节。`);
      return;
    }

    // Default: 'merge' mode
    parsedBodyChapters.forEach((block, idx) => {
      let matchIndex = -1;

      if (block.chapterNum !== null) {
        matchIndex = currentChapters.findIndex(ch => ch.order === block.chapterNum);
        if (matchIndex === -1) {
          matchIndex = currentChapters.findIndex(ch => {
            const m = ch.title.match(/第\s*([0-9０-９一二三四五六七八九十百千万零〇两]+)\s*章/);
            if (m) {
              return parseChineseNumber(m[1]) === block.chapterNum;
            }
            return false;
          });
        }
      }

      if (matchIndex === -1) {
        matchIndex = currentChapters.findIndex(ch => ch.title.trim() === block.title.trim());
      }

      if (matchIndex >= 0) {
        const existing = currentChapters[matchIndex];
        const order = existing.order || block.chapterNum || (matchIndex + 1);
        let newTitle = '';
        if (block.hasExplicitTitle && block.subTitle) {
          // If explicit title was present in imported file ("第11章 标题"):
          newTitle = `第${order}章 ${block.subTitle}`;
        } else {
          // If only chapter number was provided ("第x章\n第x章内容"), strictly save as "第x章" (无标题):
          newTitle = `第${order}章`;
        }
        currentChapters[matchIndex] = {
          ...existing,
          title: newTitle,
          content: block.content
        };
        updatedCount++;
      } else {
        const nextOrder = block.chapterNum !== null ? block.chapterNum : currentChapters.length + 1;
        const title = block.hasExplicitTitle && block.subTitle
          ? `第${nextOrder}章 ${block.subTitle}`
          : `第${nextOrder}章`;
        const newChapter: Chapter = {
          id: `ch_imp_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
          title,
          outline: '',
          content: block.content,
          order: nextOrder
        };
        currentChapters.push(newChapter);
        createdCount++;
      }
    });

    currentChapters.sort((a, b) => (a.order || 0) - (b.order || 0));
    currentChapters = currentChapters.map((ch, idx) => ({
      ...ch,
      order: idx + 1
    }));

    updateBook({ chapters: currentChapters });
    setIsImportBodyModalOpen(false);
    setActiveTab('body');
    alert(`正文导入完成！\n\n以导入正文更新了 ${updatedCount} 章已有章节，新增了 ${createdCount} 章新章节。`);
  };

  // --- Auto Chapter Outline Generation State & Helpers ---
  const [generatingOutlineId, setGeneratingOutlineId] = useState<string | null>(null);
  const [isOutlineFormatModalOpen, setIsOutlineFormatModalOpen] = useState(false);
  const [tempReferenceFormat, setTempReferenceFormat] = useState('');
  const outlineCreationPressTimer = useRef<any>(null);
  const isOutlineCreationLongPressed = useRef(false);

  const startOutlineCreationPress = (e: any, chapterId: string) => {
    if (e && 'button' in e && e.button !== 0) return;
    isOutlineCreationLongPressed.current = false;
    outlineCreationPressTimer.current = setTimeout(() => {
      isOutlineCreationLongPressed.current = true;
      setTempReferenceFormat(book?.chapterOutlineReferenceFormat || DEFAULT_CHAPTER_OUTLINE_REFERENCE_FORMAT);
      setIsOutlineFormatModalOpen(true);
      try {
        if (navigator && navigator.vibrate) {
          navigator.vibrate(60);
        }
      } catch (err) {
        console.warn('Vibration failed', err);
      }
    }, 600);
  };

  const endOutlineCreationPress = () => {
    if (outlineCreationPressTimer.current) {
      clearTimeout(outlineCreationPressTimer.current);
      outlineCreationPressTimer.current = null;
    }
  };

  const dealOutlineCreationClick = (e: any, chapterId: string) => {
    if (isOutlineCreationLongPressed.current) {
      if (e) {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
      }
      isOutlineCreationLongPressed.current = false;
      return;
    }
    handleGenerateChapterOutline(chapterId);
  };

  const handleGenerateChapterOutline = async (
    chapterId: string,
    options?: {
      version?: 'plain' | 'structured';
      previousSummary?: string;
      onSuccess?: (newOutline: string) => void;
    }
  ) => {
    if (!book) return;
    setGeneratingOutlineId(chapterId);
    try {
      const activeModel = customModels.find(m => m.id === activeModelId) || {
        id: 'gemini-3.5-flash',
        provider: 'gemini',
        modelName: 'gemini-3.5-flash',
        apiKey: '',
      };

      const sortedChapters = [...book.chapters].sort((a, b) => (a.order || 0) - (b.order || 0));
      const targetIdx = sortedChapters.findIndex(ch => ch.id === chapterId);
      const targetChapter = sortedChapters[targetIdx] || book.chapters.find(ch => ch.id === chapterId);
      const targetOrder = targetChapter?.order || (targetIdx >= 0 ? targetIdx + 1 : 1);
      const targetTitle = targetChapter?.title || `第 ${targetOrder} 章`;
      const targetContent = (targetChapter?.content || '').trim();
      const targetVersion = options?.version || 'plain';
      const targetPreviousSummary = options?.previousSummary !== undefined 
        ? options.previousSummary 
        : (targetChapter?.previousSummary || '');

      // 提取目标章节之前的前文摘要（核心宪章 + 卷纲 + 段纲 + 章纲 + 达标正文）
      const storySummary = generateStorySummaryText(book, targetIdx >= 0 ? targetIdx : undefined);

      // 提取已有大白话章纲风格参考（前序章节中已写或已生成的大白话章纲）
      const existingPlainOutlines = sortedChapters
        .filter(ch => ch.id !== chapterId && getChapterPlainOutline(ch).trim().length > 0)
        .slice(-3)
        .map(ch => ({
          title: ch.title,
          outline: getChapterPlainOutline(ch)
        }));

      const payload = {
        book,
        bookTitle: book.title || '未命名作品',
        chapterId,
        chapterTitle: targetTitle,
        chapterOrder: targetOrder,
        chapterContent: targetContent,
        storySummary,
        futureOutlines: book.futureOutlines || [],
        existingPlainOutlines,
        referenceFormat: book.chapterOutlineReferenceFormat || DEFAULT_CHAPTER_OUTLINE_REFERENCE_FORMAT,
        outlineVersion: targetVersion,
        previousSummary: targetPreviousSummary,
        modelConfig: activeModel
      };

      const res = await fetch('/api/ai/generate-chapter-outline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || '生成失败');
      }

      const data = await res.json();
      if (data.outline) {
        const updatedChapters = book.chapters.map(ch => {
          if (ch.id === chapterId) {
            const baseCh = {
              ...ch,
              ...(options?.previousSummary !== undefined ? { previousSummary: options.previousSummary } : {})
            };
            if (targetVersion === 'structured') {
              return {
                ...baseCh,
                structuredOutline: data.outline,
                isStructuredOutline: true,
                outline: baseCh.plainOutline || data.outline
              };
            } else {
              return { 
                ...baseCh, 
                plainOutline: data.outline,
                outline: data.outline 
              };
            }
          }
          return ch;
        });
        updateBook({ chapters: updatedChapters });
        // 自动将当前章节的章纲视图切换为对应版本以便用户即时查看
        setChapterOutlineViewModeMap(prev => ({
          ...prev,
          [chapterId]: targetVersion
        }));
        if (options?.onSuccess) {
          options.onSuccess(data.outline);
        }
        deductQuota(data.outline.length || 1000);
      }
    } catch (error: any) {
      console.error('Error generating chapter outline:', error);
      try {
        alert(`生成章纲失败:\n\n${error.message || error}`);
      } catch (alertErr) {
        console.error('Alert popup failed/blocked:', alertErr);
      }
    } finally {
      setGeneratingOutlineId(null);
    }
  };

  // --- 正文转章纲 弹窗与处理逻辑 (无阻塞式UI) ---
  const [isConvertToOutlineModalOpen, setIsConvertToOutlineModalOpen] = useState(false);
  const [convertOutlineMode, setConvertOutlineMode] = useState<'independent' | 'complete'>('complete');
  const [isPlainStandardModalOpen, setIsPlainStandardModalOpen] = useState(false);
  const [isStructuredStandardModalOpen, setIsStructuredStandardModalOpen] = useState(false);
  const [editingPlainStandard, setEditingPlainStandard] = useState('');
  const [editingStructuredStandard, setEditingStructuredStandard] = useState('');
  const [isConvertingContentToOutline, setIsConvertingContentToOutline] = useState(false);
  const [convertingProgress, setConvertingProgress] = useState<{ current: number; total: number; chapterTitle: string } | null>(null);
  const [selectedChapterIdsToConvert, setSelectedChapterIdsToConvert] = useState<string[]>([]);
  const [conversionStatusMap, setConversionStatusMap] = useState<Record<string, 'pending' | 'processing' | 'done' | 'failed'>>({});
  const [conversionResultMessage, setConversionResultMessage] = useState<string | null>(null);
  const isConversionCancelledRef = useRef(false);
  const conversionAbortControllerRef = useRef<AbortController | null>(null);

  // 防熄屏/防锁屏常亮设置：默认开启（可随时在弹窗内切换），通过利用浏览器视频无声保活及原生WakeLock实现
  const [keepScreenAwakeOnConvert, setKeepScreenAwakeOnConvert] = useState<boolean>(() => {
    const saved = localStorage.getItem('novelist_keep_screen_awake_on_convert');
    return saved !== null ? saved === 'true' : true;
  });

  const handleToggleKeepScreenAwake = () => {
    setKeepScreenAwakeOnConvert(prev => {
      const next = !prev;
      safeLocalStorageSet('novelist_keep_screen_awake_on_convert', String(next));
      if (!next && isConvertingContentToOutline) {
        screenWakeLockManager.disable();
        showUndoToast("防熄屏常亮已关闭");
      } else if (next && isConvertingContentToOutline) {
        screenWakeLockManager.enable().catch(() => {});
        showUndoToast("☀️ 防熄屏常亮已激活，手机屏幕将保持开启");
      } else {
        showUndoToast(next ? "已开启转换防熄屏设置" : "已关闭转换防熄屏设置");
      }
      return next;
    });
  };

  /**
   * 退出/暂停正文转章纲：用户无论在何时点击退出按钮，立即暂停当前执行并退出界面，
   * 期间已成功转换的章节大纲已写入储存，完全不受影响
   */
  const handlePauseAndExitConversion = () => {
    screenWakeLockManager.disable();
    if (isConvertingContentToOutline) {
      isConversionCancelledRef.current = true;
      if (conversionAbortControllerRef.current) {
        try {
          conversionAbortControllerRef.current.abort();
        } catch {
          // ignore
        }
      }
      setIsConvertingContentToOutline(false);
      setConvertingProgress(null);
      showUndoToast("正文转章纲已暂停并退出，已转换的章纲已妥善保存");
    }
    setIsConvertToOutlineModalOpen(false);
  };

  const handleSetConvertMode = (mode: 'independent' | 'complete') => {
    setConvertOutlineMode(mode);
    if (book) {
      const updated = { ...book, convertOutlineMode: mode };
      setBook(updated);
      updateBookInStorage(book.id, updated);
    }
  };

  const handleOpenPlainStandardModal = () => {
    setEditingPlainStandard(book?.plainOutlineStandard || DEFAULT_PLAIN_OUTLINE_STANDARD);
    setIsPlainStandardModalOpen(true);
  };

  const handleSavePlainStandard = () => {
    if (!book) return;
    const updated = { ...book, plainOutlineStandard: editingPlainStandard };
    setBook(updated);
    updateBookInStorage(book.id, updated);
    setIsPlainStandardModalOpen(false);
    showUndoToast("已成功保存本书大白话章纲标准");
  };

  const handleOpenStructuredStandardModal = () => {
    setEditingStructuredStandard(book?.structuredOutlineStandard || DEFAULT_STRUCTURED_OUTLINE_STANDARD);
    setIsStructuredStandardModalOpen(true);
  };

  const handleSaveStructuredStandard = () => {
    if (!book) return;
    const updated = { ...book, structuredOutlineStandard: editingStructuredStandard };
    setBook(updated);
    updateBookInStorage(book.id, updated);
    setIsStructuredStandardModalOpen(false);
    showUndoToast("已成功保存本书结构化章纲标准");
  };

  const handleOpenConvertToOutlineModal = () => {
    if (!book) return;
    setConversionResultMessage(null);
    setConvertOutlineMode(book.convertOutlineMode || 'complete');
    // 默认勾选：正文字数达标且【结构化章纲为空或字数不达标(<200字)】的章节
    const chaptersNeedingOutline = (book.chapters || []).filter(
      ch => (ch.content && ch.content.trim().length > 0) && (!getChapterStructuredOutline(ch) || getChapterStructuredOutline(ch).trim().length < 200)
    );
    setSelectedChapterIdsToConvert(chaptersNeedingOutline.map(c => c.id));
    
    const initialStatus: Record<string, 'pending' | 'processing' | 'done' | 'failed'> = {};
    (book.chapters || []).forEach(ch => {
      initialStatus[ch.id] = 'pending';
    });
    setConversionStatusMap(initialStatus);
    setIsConvertToOutlineModalOpen(true);
  };

  const handleStartConvertContentToOutlines = async () => {
    if (!book) return;
    if (isConvertingContentToOutline) return;
    if (selectedChapterIdsToConvert.length === 0) {
      setConversionResultMessage("请至少勾选一个包含正文的章节进行转换！");
      return;
    }

    const chaptersToProcess = (book.chapters || []).filter(
      ch => selectedChapterIdsToConvert.includes(ch.id)
    );

    isConversionCancelledRef.current = false;
    conversionAbortControllerRef.current = new AbortController();
    setIsConvertingContentToOutline(true);
    setConversionResultMessage(null);
    let successCount = 0;
    let failCount = 0;

    if (keepScreenAwakeOnConvert) {
      screenWakeLockManager.enable().catch(err => {
        console.warn('Failed to enable screen wake lock:', err);
      });
    }

    const activeModel = customModels.find(m => m.id === activeModelId) || {
      id: 'gemini-3.5-flash',
      provider: 'gemini',
      modelName: 'gemini-3.5-flash',
      apiKey: '',
    };

    try {
      const sortedChapters = [...(book.chapters || [])].sort((a, b) => (a.order || 0) - (b.order || 0));

      for (let i = 0; i < chaptersToProcess.length; i++) {
        if (isConversionCancelledRef.current) {
          console.log("正文转章纲已由用户请求暂停退出");
          break;
        }

        const targetCh = chaptersToProcess[i];
        const targetIdx = sortedChapters.findIndex(c => c.id === targetCh.id);
        const targetOrder = targetCh.order || (targetIdx >= 0 ? targetIdx + 1 : i + 1);

        setConvertingProgress({
          current: i + 1,
          total: chaptersToProcess.length,
          chapterTitle: targetCh.title
        });
        setConversionStatusMap(prev => ({ ...prev, [targetCh.id]: 'processing' }));

        // 提取该章节之前的前文摘要（仅在完整转换模式下提供，用于第二道程序校准时间线和空间线）
        const storySummary = convertOutlineMode === 'independent'
          ? ''
          : generateStorySummaryText(book, targetIdx >= 0 ? targetIdx : undefined);

        try {
          const res = await fetch('/api/ai/convert-content-to-chapter-outline', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: conversionAbortControllerRef.current?.signal,
            body: JSON.stringify({
              chapterTitle: targetCh.title,
              chapterOrder: targetOrder,
              content: targetCh.content || '',
              storySummary: storySummary,
              modelConfig: activeModel,
              mode: convertOutlineMode,
              customStandard: book.structuredOutlineStandard || DEFAULT_STRUCTURED_OUTLINE_STANDARD
            })
          });

          if (isConversionCancelledRef.current) {
            break;
          }

          if (!res.ok) {
            const errData = await res.json();
            throw new Error(errData.error || '生成失败');
          }

          const data = await res.json();
          if (data.outline) {
            setBook(prevBook => {
              if (!prevBook) return prevBook;
              const updated = prevBook.chapters.map(ch => 
                ch.id === targetCh.id ? { 
                  ...ch, 
                  structuredOutline: data.outline,
                  outline: data.outline, 
                  isStructuredOutline: true 
                } : ch
              );
              const newBook = { ...prevBook, chapters: updated };
              updateBookInStorage(newBook.id, newBook);
              return newBook;
            });

            deductQuota(data.outline.length || 1000);
            setConversionStatusMap(prev => ({ ...prev, [targetCh.id]: 'done' }));
            successCount++;
          } else {
            throw new Error('未返回有效大纲');
          }
        } catch (err: any) {
          if (isConversionCancelledRef.current || err.name === 'AbortError') {
            console.log("正文转章纲已由用户请求暂停退出");
            break;
          }
          console.error(`Error converting chapter ${targetCh.title}:`, err);
          setConversionStatusMap(prev => ({ ...prev, [targetCh.id]: 'failed' }));
          failCount++;
        }

        if (isConversionCancelledRef.current) {
          break;
        }
      }

      if (!isConversionCancelledRef.current) {
        setConversionResultMessage(
          `🎉 转换完成！已成功为 ${successCount} 个章节以【${convertOutlineMode === 'independent' ? '独立转换（只看本章正文）' : '完整转换（正文提炼 + 前文摘要校准）'}】模式写入标准化章纲。` +
          (failCount > 0 ? `\n（其中 ${failCount} 个章节转换失败，请检查网络或配置）` : '')
        );
      }
    } catch (globalErr: any) {
      if (!isConversionCancelledRef.current) {
        console.error('Global error converting content to outline:', globalErr);
        setConversionResultMessage(`转换过程发生异常：${globalErr.message || globalErr}`);
      }
    } finally {
      screenWakeLockManager.disable();
      setIsConvertingContentToOutline(false);
      setConvertingProgress(null);
      conversionAbortControllerRef.current = null;
    }
  };

  // --- 一键正文转大白话 逻辑 ---
  const handleConvertContentToPlainOutlines = async () => {
    if (!book || !book.chapters || book.chapters.length === 0) {
      setConversionResultMessage("当前书籍暂无任何章节。");
      return;
    }
    if (isConvertingContentToOutline) return;

    // 筛选：所有有正文、且大白话版本章纲少于200字的章节
    const sortedChapters = [...book.chapters].sort((a, b) => (a.order || 0) - (b.order || 0));
    const targetChapters = sortedChapters.filter(ch => {
      const contentLen = (ch.content || '').trim().length;
      const plainLen = getChapterPlainOutline(ch).trim().length;
      return contentLen > 0 && plainLen < 200;
    });

    // 修复：一键正文转大白话功能会选中所有章节中，大白话章纲少于200字的章纲
    const targetIds = targetChapters.map(c => c.id);
    setSelectedChapterIdsToConvert(targetIds);

    if (targetChapters.length === 0) {
      setConversionResultMessage("💡 未检测到符合条件的章节（所有包含正文的章节，大白话章纲字数均已达到 200 字以上）。");
      return;
    }

    isConversionCancelledRef.current = false;
    conversionAbortControllerRef.current = new AbortController();
    setIsConvertingContentToOutline(true);
    setConversionResultMessage(null);
    let successCount = 0;
    let failCount = 0;

    if (keepScreenAwakeOnConvert) {
      screenWakeLockManager.enable().catch(err => {
        console.warn('Failed to enable screen wake lock:', err);
      });
    }

    const activeModel = customModels.find(m => m.id === activeModelId) || {
      id: 'gemini-3.5-flash',
      provider: 'gemini',
      modelName: 'gemini-3.5-flash',
      apiKey: '',
    };

    try {
      for (let i = 0; i < targetChapters.length; i++) {
        if (isConversionCancelledRef.current) {
          console.log("正文转大白话已由用户请求暂停退出");
          break;
        }

        const targetCh = targetChapters[i];
        setConvertingProgress({
          current: i + 1,
          total: targetChapters.length,
          chapterTitle: targetCh.title
        });
        setConversionStatusMap(prev => ({ ...prev, [targetCh.id]: 'processing' }));

        try {
          const storySummary = convertOutlineMode === 'independent'
            ? ''
            : generateStorySummaryText(book, targetChapters.findIndex(c => c.id === targetCh.id));

          const res = await fetch('/api/ai/generate-chapter-outline', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: conversionAbortControllerRef.current?.signal,
            body: JSON.stringify({
              chapterId: targetCh.id,
              chapterTitle: targetCh.title,
              chapterOrder: targetCh.order || (i + 1),
              chapterContent: targetCh.content || '',
              modelConfig: activeModel,
              mode: convertOutlineMode,
              customStandard: book.plainOutlineStandard || DEFAULT_PLAIN_OUTLINE_STANDARD,
              outlineVersion: 'plain',
              storySummary: storySummary
            })
          });

          if (isConversionCancelledRef.current) {
            break;
          }

          if (!res.ok) {
            const errData = await res.json();
            throw new Error(errData.error || '生成失败');
          }

          const data = await res.json();
          if (data.outline) {
            setBook(prevBook => {
              if (!prevBook) return prevBook;
              const updated = prevBook.chapters.map(ch => 
                ch.id === targetCh.id ? { 
                  ...ch, 
                  plainOutline: data.outline,
                  outline: ch.isStructuredOutline ? ch.outline : data.outline
                } : ch
              );
              const newBook = { ...prevBook, chapters: updated };
              updateBookInStorage(newBook.id, newBook);
              return newBook;
            });

            // 自动同步切换章节视图为大白话模式
            setChapterOutlineViewModeMap(prev => ({
              ...prev,
              [targetCh.id]: 'plain'
            }));

            deductQuota(data.outline.length || 1000);
            setConversionStatusMap(prev => ({ ...prev, [targetCh.id]: 'done' }));
            successCount++;
          } else {
            throw new Error('未返回有效大纲');
          }
        } catch (err: any) {
          if (isConversionCancelledRef.current || err.name === 'AbortError') {
            console.log("正文转大白话已由用户请求暂停退出");
            break;
          }
          console.error(`Error converting content to plain outline for ${targetCh.title}:`, err);
          setConversionStatusMap(prev => ({ ...prev, [targetCh.id]: 'failed' }));
          failCount++;
        }

        if (isConversionCancelledRef.current) {
          break;
        }
      }

      if (!isConversionCancelledRef.current) {
        setConversionResultMessage(
          `🎉 一键正文转大白话完成！已成功为 ${successCount} 个章节以【${convertOutlineMode === 'independent' ? '独立转换' : '完整转换'}】模式根据正文提炼并生成大白话章纲。` +
          (failCount > 0 ? `\n（其中 ${failCount} 个章节生成失败，请重试）` : '')
        );
      }
    } catch (globalErr: any) {
      if (!isConversionCancelledRef.current) {
        console.error('Global error converting content to plain outline:', globalErr);
        setConversionResultMessage(`转换过程发生异常：${globalErr.message || globalErr}`);
      }
    } finally {
      screenWakeLockManager.disable();
      setIsConvertingContentToOutline(false);
      setConvertingProgress(null);
      conversionAbortControllerRef.current = null;
    }
  };

  // --- 一键白转结构化 逻辑 ---
  const handleConvertPlainToStructured = () => {
    if (!book || !book.chapters || book.chapters.length === 0) {
      setConversionResultMessage("当前书籍暂无任何章节。");
      return;
    }

    let movedCount = 0;
    const updatedChapters = book.chapters.map(ch => {
      const plainContent = getChapterPlainOutline(ch).trim();
      const structContent = getChapterStructuredOutline(ch).trim();

      // 所有结构化版本章纲空置，但大白话版本章纲高于50字的章纲
      if (structContent.length === 0 && plainContent.length > 50) {
        movedCount++;
        return {
          ...ch,
          structuredOutline: plainContent,
          isStructuredOutline: true,
          plainOutline: '',
          outline: plainContent
        };
      }
      return ch;
    });

    if (movedCount > 0) {
      updateBook({ chapters: updatedChapters });
      setConversionResultMessage(`✅ 已成功将 ${movedCount} 个章节的大白话章纲迁移至结构化章纲，大白话版本章纲内容已清空归零。`);
    } else {
      setConversionResultMessage("💡 未检测到符合条件的章节（需满足：结构化版本章纲空置，且大白话版本章纲字数高于50字）。");
    }
  };

  // --- AI 自动解构大白话章纲撰写规则 状态与断点续跑支持 ---
  const [isExtractingOutlineModalOpen, setIsExtractingOutlineModalOpen] = useState(false);
  const [isExtractingOutlineActive, setIsExtractingOutlineActive] = useState(false);
  const [isExtractingOutlinePaused, setIsExtractingOutlinePaused] = useState(false);
  const [extractingOutlineCurrentIndex, setExtractingOutlineCurrentIndex] = useState(0);
  const [extractingOutlineChaptersList, setExtractingOutlineChaptersList] = useState<Array<{ chapterId: string; title: string; order: number; outline: string }>>([]);
  const [extractingOutlineLogs, setExtractingOutlineLogs] = useState<Array<{ chapterTitle: string; decision: string; thought: string; chapterIndex: number }>>([]);
  const [extractedOutlineRuleText, setExtractedOutlineRuleText] = useState<string>('');
  const [extractingOutlineTargetRuleId, setExtractingOutlineTargetRuleId] = useState<string | null>(null);
  const extractingOutlineAbortRef = useRef<boolean>(false);

  // 同步保存规则到书籍宪章
  const saveExtractedRuleToBook = (ruleText: string, targetRuleId?: string | null, iteratedCount?: number) => {
    if (!book) return;
    let updatedRules = [...(book.writingRules || [])];
    const sortedChapters = [...(book.chapters || [])].sort((a, b) => (a.order || 0) - (b.order || 0));

    if (targetRuleId && targetRuleId !== 'global') {
      const exists = updatedRules.some(r => r.id === targetRuleId);
      if (exists) {
        updatedRules = updatedRules.map(r => r.id === targetRuleId ? {
          ...r,
          rule: ruleText,
          ...(iteratedCount !== undefined ? { iteratedChapterCount: iteratedCount } : {})
        } : r);
      } else {
        updatedRules.push({
          id: targetRuleId,
          type: 'outline',
          startChapter: 1,
          endChapter: sortedChapters.length || 10,
          isUniversal: true,
          rule: ruleText,
          iteratedChapterCount: iteratedCount ?? 0
        });
      }
    } else {
      const firstUnlockedOutlineRule = updatedRules.find(r => r.type === 'outline' && !r.locked);
      if (firstUnlockedOutlineRule) {
        updatedRules = updatedRules.map(r => r.id === firstUnlockedOutlineRule.id ? {
          ...r,
          rule: ruleText,
          ...(iteratedCount !== undefined ? { iteratedChapterCount: iteratedCount } : {})
        } : r);
      } else {
        const newRule: WritingRule = {
          id: 'wr_out_' + Date.now(),
          type: 'outline',
          startChapter: 1,
          endChapter: sortedChapters.length || 10,
          isUniversal: true,
          rule: ruleText,
          iteratedChapterCount: iteratedCount ?? 0
        };
        updatedRules.push(newRule);
      }
    }
    updateBook({ writingRules: updatedRules });
  };

  // 逐章解构循环执行器
  const runExtractOutlineRulesLoop = async (
    startIndex: number,
    chapters: Array<{ chapterId: string; title: string; order: number; outline: string }>,
    initialRuleText: string,
    targetRuleId: string | null,
    existingLogs: Array<{ chapterTitle: string; decision: string; thought: string; chapterIndex: number }>
  ) => {
    extractingOutlineAbortRef.current = false;
    setIsExtractingOutlineActive(true);
    setIsExtractingOutlinePaused(false);

    let currentRules = initialRuleText;
    let currentLogs = [...existingLogs];

    const activeModel = customModels.find(m => m.id === activeModelId) || {
      id: 'gemini-3.5-flash',
      provider: 'gemini',
      modelName: 'gemini-3.5-flash',
      apiKey: '',
    };

    for (let i = startIndex; i < chapters.length; i++) {
      if (extractingOutlineAbortRef.current) {
        setIsExtractingOutlineActive(false);
        setIsExtractingOutlinePaused(true);
        setExtractingOutlineCurrentIndex(i);
        saveExtractedRuleToBook(currentRules, targetRuleId, i);
        return;
      }

      setExtractingOutlineCurrentIndex(i);
      const ch = chapters[i];

      try {
        const stepType = (i === 0 && !currentRules.trim()) ? 'initial' : 'update';
        const res = await fetch('/api/ai/step-extract-outline-writing-rules', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            stepType,
            chapter: ch,
            currentRules: currentRules,
            modelConfig: activeModel
          })
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || '单步解构失败');
        }

        const data = await res.json();
        const iteratedCount = i + 1;
        setExtractingOutlineCurrentIndex(iteratedCount);

        if (data.rule && data.rule.trim()) {
          currentRules = data.rule.trim();
          setExtractedOutlineRuleText(currentRules);
          saveExtractedRuleToBook(currentRules, targetRuleId, iteratedCount);
          deductQuota(currentRules.length || 500);
        } else {
          saveExtractedRuleToBook(currentRules, targetRuleId, iteratedCount);
        }

        const newLog = {
          chapterTitle: ch.title,
          decision: data.decision || 'UNCHANGED',
          thought: data.thought || '规则比对完成',
          chapterIndex: i + 1
        };
        currentLogs = [...currentLogs, newLog];
        setExtractingOutlineLogs(currentLogs);

      } catch (err: any) {
        console.error(`Error extracting outline rule for chapter ${ch.title}:`, err);
        const failLog = {
          chapterTitle: ch.title,
          decision: 'FAILED',
          thought: `解构出错：${err.message || '网络波动'}，已保留当前规则并继续`,
          chapterIndex: i + 1
        };
        currentLogs = [...currentLogs, failLog];
        setExtractingOutlineLogs(currentLogs);
      }

      if (extractingOutlineAbortRef.current) {
        setIsExtractingOutlineActive(false);
        setIsExtractingOutlinePaused(true);
        setExtractingOutlineCurrentIndex(i + 1);
        saveExtractedRuleToBook(currentRules, targetRuleId, i + 1);
        return;
      }
    }

    setExtractingOutlineCurrentIndex(chapters.length);
    saveExtractedRuleToBook(currentRules, targetRuleId, chapters.length);
    setIsExtractingOutlineActive(false);
    setIsExtractingOutlinePaused(false);
  };

  // 打开大白话章纲撰写规则生成界面并开始
  const handleOpenExtractOutlineRulesModal = (targetRuleId?: string) => {
    if (!book || !book.chapters || book.chapters.length === 0) {
      alert("当前书籍暂无任何章节。请先添加章节并录入/生成大白话版本章纲。");
      return;
    }

    const sortedChapters = [...book.chapters].sort((a, b) => (a.order || 0) - (b.order || 0));
    const validPlainOutlines = sortedChapters
      .map((ch, idx) => ({
        chapterId: ch.id,
        title: ch.title || `第 ${ch.order || idx + 1} 章`,
        order: ch.order || (idx + 1),
        outline: getChapterPlainOutline(ch).trim()
      }))
      .filter(item => item.outline.length > 20);

    if (validPlainOutlines.length === 0) {
      alert("💡 未检测到有效的大白话版本章纲（需满足：大白话章纲字数大于20字）。\n\n请先前往「大纲模块」或使用「一键正文转大白话」生成大白话章纲后，再进行解构提炼。");
      return;
    }

    let initialRule = '';
    let savedIteratedCount = 0;
    if (targetRuleId && targetRuleId !== 'global') {
      const found = (book.writingRules || []).find(r => r.id === targetRuleId);
      if (found) {
        initialRule = found.rule || '';
        savedIteratedCount = found.iteratedChapterCount || 0;
      }
    } else {
      const firstUnlocked = (book.writingRules || []).find(r => r.type === 'outline' && !r.locked);
      if (firstUnlocked) {
        initialRule = firstUnlocked.rule || '';
        savedIteratedCount = firstUnlocked.iteratedChapterCount || 0;
      }
    }

    let startIdx = Math.min(Math.max(0, savedIteratedCount), validPlainOutlines.length);
    if (startIdx >= validPlainOutlines.length && !initialRule.trim()) {
      startIdx = 0;
    }

    setExtractingOutlineChaptersList(validPlainOutlines);
    setExtractingOutlineTargetRuleId(targetRuleId || 'global');
    setExtractedOutlineRuleText(initialRule);
    setExtractingOutlineCurrentIndex(startIdx);

    let initialLogs: Array<{ chapterTitle: string; decision: string; thought: string; chapterIndex: number }> = [];
    if (startIdx > 0) {
      initialLogs.push({
        chapterTitle: `第 1 ~ ${startIdx} 章`,
        decision: 'UNCHANGED',
        thought: `[断点记忆] 已自动加载已迭代记录至第 ${startIdx} 章。即将从第 ${startIdx + 1} 章继续解构优化`,
        chapterIndex: startIdx
      });
    }
    setExtractingOutlineLogs(initialLogs);
    setIsExtractingOutlineModalOpen(true);

    // 启动逐章循环
    if (startIdx < validPlainOutlines.length) {
      runExtractOutlineRulesLoop(startIdx, validPlainOutlines, initialRule, targetRuleId || 'global', initialLogs);
    } else {
      setIsExtractingOutlineActive(false);
      setIsExtractingOutlinePaused(false);
    }
  };

  // 暂停解析
  const handlePauseExtractOutlineRules = () => {
    extractingOutlineAbortRef.current = true;
  };

  // 断点续跑 / 继续解析
  const handleResumeExtractOutlineRules = () => {
    if (isExtractingOutlineActive) return;
    const startIdx = Math.min(extractingOutlineCurrentIndex, extractingOutlineChaptersList.length);
    if (startIdx >= extractingOutlineChaptersList.length) {
      alert("已处理完所有章节！如需重新分析，请点击「重新从头开始」。");
      return;
    }
    runExtractOutlineRulesLoop(
      startIdx,
      extractingOutlineChaptersList,
      extractedOutlineRuleText,
      extractingOutlineTargetRuleId,
      extractingOutlineLogs
    );
  };

  // 重新从头开始
  const handleRestartExtractOutlineRules = () => {
    extractingOutlineAbortRef.current = false;
    setExtractingOutlineLogs([]);
    setExtractingOutlineCurrentIndex(0);
    setExtractedOutlineRuleText('');
    saveExtractedRuleToBook('', extractingOutlineTargetRuleId, 0);
    runExtractOutlineRulesLoop(
      0,
      extractingOutlineChaptersList,
      '',
      extractingOutlineTargetRuleId,
      []
    );
  };

  // --- AI 自动解构正文撰写规则 状态与断点续跑支持 ---
  const [isExtractingBodyModalOpen, setIsExtractingBodyModalOpen] = useState(false);
  const [isExtractingBodyActive, setIsExtractingBodyActive] = useState(false);
  const [isExtractingBodyPaused, setIsExtractingBodyPaused] = useState(false);
  const [extractingBodyCurrentIndex, setExtractingBodyCurrentIndex] = useState(0);
  const [extractingBodyChaptersList, setExtractingBodyChaptersList] = useState<Array<{ chapterId: string; title: string; order: number; content: string; outline: string }>>([]);
  const [extractingBodyLogs, setExtractingBodyLogs] = useState<Array<{ chapterTitle: string; decision: string; thought: string; chapterIndex: number }>>([]);
  const [extractedBodyRuleText, setExtractedBodyRuleText] = useState<string>('');
  const [extractingBodyTargetRuleId, setExtractingBodyTargetRuleId] = useState<string | null>(null);
  const extractingBodyAbortRef = useRef<boolean>(false);

  // 同步保存正文规则到书籍宪章
  const saveExtractedBodyRuleToBook = (ruleText: string, targetRuleId?: string | null, iteratedCount?: number) => {
    if (!book) return;
    let updatedRules = [...(book.writingRules || [])];
    const sortedChapters = [...(book.chapters || [])].sort((a, b) => (a.order || 0) - (b.order || 0));

    if (targetRuleId && targetRuleId !== 'global') {
      const exists = updatedRules.some(r => r.id === targetRuleId);
      if (exists) {
        updatedRules = updatedRules.map(r => r.id === targetRuleId ? {
          ...r,
          rule: ruleText,
          ...(iteratedCount !== undefined ? { iteratedChapterCount: iteratedCount } : {})
        } : r);
      } else {
        updatedRules.push({
          id: targetRuleId,
          type: 'body',
          startChapter: 1,
          endChapter: sortedChapters.length || 10,
          isUniversal: true,
          rule: ruleText,
          iteratedChapterCount: iteratedCount ?? 0
        });
      }
    } else {
      const firstUnlockedBodyRule = updatedRules.find(r => r.type === 'body' && !r.locked);
      if (firstUnlockedBodyRule) {
        updatedRules = updatedRules.map(r => r.id === firstUnlockedBodyRule.id ? {
          ...r,
          rule: ruleText,
          ...(iteratedCount !== undefined ? { iteratedChapterCount: iteratedCount } : {})
        } : r);
      } else {
        const newRule: WritingRule = {
          id: 'wr_body_' + Date.now(),
          type: 'body',
          startChapter: 1,
          endChapter: sortedChapters.length || 10,
          isUniversal: true,
          rule: ruleText,
          iteratedChapterCount: iteratedCount ?? 0
        };
        updatedRules.push(newRule);
      }
    }
    updateBook({ writingRules: updatedRules });
  };

  // 逐章正文解构循环执行器
  const runExtractBodyRulesLoop = async (
    startIndex: number,
    chapters: Array<{ chapterId: string; title: string; order: number; content: string; outline: string }>,
    initialRuleText: string,
    targetRuleId: string | null,
    existingLogs: Array<{ chapterTitle: string; decision: string; thought: string; chapterIndex: number }>
  ) => {
    extractingBodyAbortRef.current = false;
    setIsExtractingBodyActive(true);
    setIsExtractingBodyPaused(false);

    let currentRules = initialRuleText;
    let currentLogs = [...existingLogs];

    const activeModel = customModels.find(m => m.id === activeModelId) || {
      id: 'gemini-3.5-flash',
      provider: 'gemini',
      modelName: 'gemini-3.5-flash',
      apiKey: '',
    };

    for (let i = startIndex; i < chapters.length; i++) {
      if (extractingBodyAbortRef.current) {
        setIsExtractingBodyActive(false);
        setIsExtractingBodyPaused(true);
        setExtractingBodyCurrentIndex(i);
        saveExtractedBodyRuleToBook(currentRules, targetRuleId, i);
        return;
      }

      setExtractingBodyCurrentIndex(i);
      const ch = chapters[i];

      try {
        const stepType = (i === 0 && !currentRules.trim()) ? 'initial' : 'update';
        const res = await fetch('/api/ai/step-extract-body-writing-rules', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            stepType,
            chapter: ch,
            currentRules: currentRules,
            modelConfig: activeModel
          })
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || '单步正文解构失败');
        }

        const data = await res.json();
        const iteratedCount = i + 1;
        setExtractingBodyCurrentIndex(iteratedCount);

        if (data.rule && data.rule.trim()) {
          currentRules = data.rule.trim();
          setExtractedBodyRuleText(currentRules);
          saveExtractedBodyRuleToBook(currentRules, targetRuleId, iteratedCount);
          deductQuota(currentRules.length || 500);
        } else {
          saveExtractedBodyRuleToBook(currentRules, targetRuleId, iteratedCount);
        }

        const newLog = {
          chapterTitle: ch.title,
          decision: data.decision || 'UNCHANGED',
          thought: data.thought || '正文规则比对完成',
          chapterIndex: i + 1
        };
        currentLogs = [...currentLogs, newLog];
        setExtractingBodyLogs(currentLogs);

      } catch (err: any) {
        console.error(`Error extracting body rule for chapter ${ch.title}:`, err);
        const failLog = {
          chapterTitle: ch.title,
          decision: 'FAILED',
          thought: `解构出错：${err.message || '网络波动'}，已保留当前规则并继续`,
          chapterIndex: i + 1
        };
        currentLogs = [...currentLogs, failLog];
        setExtractingBodyLogs(currentLogs);
      }

      if (extractingBodyAbortRef.current) {
        setIsExtractingBodyActive(false);
        setIsExtractingBodyPaused(true);
        setExtractingBodyCurrentIndex(i + 1);
        saveExtractedBodyRuleToBook(currentRules, targetRuleId, i + 1);
        return;
      }
    }

    setExtractingBodyCurrentIndex(chapters.length);
    saveExtractedBodyRuleToBook(currentRules, targetRuleId, chapters.length);
    setIsExtractingBodyActive(false);
    setIsExtractingBodyPaused(false);
  };

  // 打开正文撰写规则生成界面并开始逐章解析
  const handleOpenExtractBodyRulesModal = (targetRuleId?: string) => {
    if (!book || !book.chapters || book.chapters.length === 0) {
      alert("当前书籍暂无任何章节。请先添加章节并录入/生成章节正文。");
      return;
    }

    const sortedChapters = [...book.chapters].sort((a, b) => (a.order || 0) - (b.order || 0));
    const validBodyChapters = sortedChapters
      .map((ch, idx) => ({
        chapterId: ch.id,
        title: ch.title || `第 ${ch.order || idx + 1} 章`,
        order: ch.order || (idx + 1),
        content: (ch.content || '').trim(),
        outline: getChapterPlainOutline(ch).trim()
      }))
      .filter(item => item.content.length > 50);

    if (validBodyChapters.length === 0) {
      alert("💡 未检测到有效的正文样本（需满足：章节正文字数大于50字）。\n\n请先前往「正文写作」模块录入或生成章节正文后，再进行正文撰写规则的解构提炼。");
      return;
    }

    let initialRule = '';
    let savedIteratedCount = 0;
    if (targetRuleId && targetRuleId !== 'global') {
      const found = (book.writingRules || []).find(r => r.id === targetRuleId);
      if (found) {
        initialRule = found.rule || '';
        savedIteratedCount = found.iteratedChapterCount || 0;
      }
    } else {
      const firstUnlocked = (book.writingRules || []).find(r => r.type === 'body' && !r.locked);
      if (firstUnlocked) {
        initialRule = firstUnlocked.rule || '';
        savedIteratedCount = firstUnlocked.iteratedChapterCount || 0;
      }
    }

    let startIdx = Math.min(Math.max(0, savedIteratedCount), validBodyChapters.length);
    if (startIdx >= validBodyChapters.length && !initialRule.trim()) {
      startIdx = 0;
    }

    setExtractingBodyChaptersList(validBodyChapters);
    setExtractingBodyTargetRuleId(targetRuleId || 'global');
    setExtractedBodyRuleText(initialRule);
    setExtractingBodyCurrentIndex(startIdx);

    let initialLogs: Array<{ chapterTitle: string; decision: string; thought: string; chapterIndex: number }> = [];
    if (startIdx > 0) {
      initialLogs.push({
        chapterTitle: `第 1 ~ ${startIdx} 章`,
        decision: 'UNCHANGED',
        thought: `[断点记忆] 已自动加载已迭代记录至第 ${startIdx} 章。即将从第 ${startIdx + 1} 章继续解构优化`,
        chapterIndex: startIdx
      });
    }
    setExtractingBodyLogs(initialLogs);
    setIsExtractingBodyModalOpen(true);

    // 启动逐章正文循环
    if (startIdx < validBodyChapters.length) {
      runExtractBodyRulesLoop(startIdx, validBodyChapters, initialRule, targetRuleId || 'global', initialLogs);
    } else {
      setIsExtractingBodyActive(false);
      setIsExtractingBodyPaused(false);
    }
  };

  // 暂停正文解析
  const handlePauseExtractBodyRules = () => {
    extractingBodyAbortRef.current = true;
  };

  // 断点续跑 / 继续正文解析
  const handleResumeExtractBodyRules = () => {
    if (isExtractingBodyActive) return;
    const startIdx = Math.min(extractingBodyCurrentIndex, extractingBodyChaptersList.length);
    if (startIdx >= extractingBodyChaptersList.length) {
      alert("已处理完所有章节正文！如需重新分析，请点击「重新从头开始」。");
      return;
    }
    runExtractBodyRulesLoop(
      startIdx,
      extractingBodyChaptersList,
      extractedBodyRuleText,
      extractingBodyTargetRuleId,
      extractingBodyLogs
    );
  };

  // 重新从头开始正文解析
  const handleRestartExtractBodyRules = () => {
    extractingBodyAbortRef.current = false;
    setExtractingBodyLogs([]);
    setExtractingBodyCurrentIndex(0);
    setExtractedBodyRuleText('');
    saveExtractedBodyRuleToBook('', extractingBodyTargetRuleId, 0);
    runExtractBodyRulesLoop(
      0,
      extractingBodyChaptersList,
      '',
      extractingBodyTargetRuleId,
      []
    );
  };

  // --- 导入段纲 状态与处理逻辑 ---
  const [isImportSegmentOutlineModalOpen, setIsImportSegmentOutlineModalOpen] = useState(false);
  const [importSegmentOutlineText, setImportSegmentOutlineText] = useState('');

  const handleExecuteImportSegmentOutlines = () => {
    if (!book) return;
    if (!importSegmentOutlineText.trim()) {
      alert("请输入或粘贴需要导入的段纲文本！");
      return;
    }
    const blocks = importSegmentOutlineText.split(/\n\s*(?=第\s*\d+\s*[~～-]\s*\d+\s*章|第\s*[一二三四五六七八九十\d]+\s*段)/g).filter(b => b.trim());
    let currentVS = [...(book.volumeSegments || [])];
    let updatedCount = 0;
    let createdCount = 0;

    blocks.forEach((blk, idx) => {
      const trimmed = blk.trim();
      const firstLine = trimmed.split('\n')[0].trim();
      const content = trimmed.substring(firstLine.length).trim();
      const rangeMatch = firstLine.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
      let targetOrder = currentVS.length + 1;
      if (rangeMatch) {
        const start = parseInt(rangeMatch[1], 10);
        targetOrder = Math.ceil(start / 15);
      }
      const existingIdx = currentVS.findIndex(vs => vs.order === targetOrder);
      if (existingIdx >= 0) {
        currentVS[existingIdx] = {
          ...currentVS[existingIdx],
          title: formatSegmentTitle(targetOrder, firstLine),
          outline: content || currentVS[existingIdx].outline
        };
        updatedCount++;
      } else {
        currentVS.push({
          id: 'vs_' + Date.now() + '_' + idx,
          title: formatSegmentTitle(targetOrder, firstLine),
          outline: content,
          order: targetOrder
        });
        createdCount++;
      }
    });

    currentVS.sort((a, b) => (a.order || 0) - (b.order || 0));
    updateBook({ volumeSegments: currentVS });
    setIsImportSegmentOutlineModalOpen(false);
    setImportSegmentOutlineText('');
    alert(`段纲导入完成！已更新 ${updatedCount} 段已有段纲，新增 ${createdCount} 段段纲。`);
  };

  // --- 章纲转段纲 弹窗与处理逻辑 (无阻塞式UI) ---
  const [isConvertChapterToSegmentModalOpen, setIsConvertChapterToSegmentModalOpen] = useState(false);
  const [isConvertingChapterToSegment, setIsConvertingChapterToSegment] = useState(false);
  const [convertingSegmentProgress, setConvertingSegmentProgress] = useState<{ current: number; total: number; segmentTitle: string } | null>(null);
  const [selectedSegmentOrdersToConvert, setSelectedSegmentOrdersToConvert] = useState<number[]>([]);
  const [segmentConversionStatusMap, setSegmentConversionStatusMap] = useState<Record<number, 'pending' | 'processing' | 'done' | 'failed'>>({});
  const [segmentConversionResultMessage, setSegmentConversionResultMessage] = useState<string | null>(null);
  const [expandedSegmentOrders, setExpandedSegmentOrders] = useState<number[]>([]);

  // 计算每15章一个段纲的完整性与生成资格（实时响应章节增删改查，杜绝幽灵章节/已删除章节残留）
  const getSegmentOutlineEligibilityList = () => {
    if (!book) return [];
    // 严格以当前内存与状态中的真实 chapters 为唯一数据源，按序号规范化
    const currentChapters = (book.chapters || []).map((ch, idx) => ({
      ...ch,
      order: idx + 1
    }));
    const totalChapters = currentChapters.length;
    const maxOrder = Math.max(1, Math.ceil(totalChapters / 15));
    const segmentsInfo = [];

    for (let k = 1; k <= maxOrder; k++) {
      const startCh = (k - 1) * 15 + 1;
      const endCh = k * 15;
      const title = `第${startCh}～${endCh}章`;

      const chapterItems: { order: number; title: string; outline: string; hasSubstantiveOutline: boolean; charCount: number; exists: boolean }[] = [];
      let validCount = 0;

      for (let c = startCh; c <= endCh; c++) {
        // 直接从规范化后的真实章节数组中按下标获取第 c 章（c - 1），保证 100% 实时对齐
        const found = currentChapters[c - 1];
        if (found) {
          const outlineTrimmed = (found.outline || '').trim();
          // 章纲内容实质性检查 (有实质字数)
          const hasSubstantive = outlineTrimmed.length >= 50;
          if (hasSubstantive) validCount++;
          chapterItems.push({
            order: c,
            title: found.title || `第${c}章`,
            outline: found.outline || '',
            hasSubstantiveOutline: hasSubstantive,
            charCount: outlineTrimmed.length,
            exists: true
          });
        } else {
          chapterItems.push({
            order: c,
            title: `第${c}章 (未创建)`,
            outline: '',
            hasSubstantiveOutline: false,
            charCount: 0,
            exists: false
          });
        }
      }

      // 严格规则：每一个段纲都包括每15章（不满15章不生成，如第16～30章若22～30章无章纲则不可生成）
      const isEligible = validCount === 15;
      const existingVS = (book.volumeSegments || []).find(vs => vs.order === k || vs.title.includes(`${startCh}～${endCh}`));

      segmentsInfo.push({
        order: k,
        startChapter: startCh,
        endChapter: endCh,
        title,
        isEligible,
        validCount,
        totalCount: 15,
        chapters: chapterItems,
        existingOutline: existingVS?.outline || ''
      });
    }

    return segmentsInfo;
  };

  const handleOpenConvertChapterToSegmentModal = () => {
    if (!book) return;
    setSegmentConversionResultMessage(null);
    const list = getSegmentOutlineEligibilityList();
    // 默认勾选：满足15章章纲条件且【段纲为空或字数不达标(<400字)】的段纲
    const defaultOrders = list.filter(item => item.isEligible && (!item.existingOutline || item.existingOutline.trim().length < 400)).map(item => item.order);
    setSelectedSegmentOrdersToConvert(defaultOrders);

    const initialStatus: Record<number, 'pending' | 'processing' | 'done' | 'failed'> = {};
    list.forEach(item => {
      initialStatus[item.order] = 'pending';
    });
    setSegmentConversionStatusMap(initialStatus);
    setIsConvertChapterToSegmentModalOpen(true);
  };

  const handleStartConvertChapterToSegment = async () => {
    if (!book) return;
    if (isConvertingChapterToSegment) return;
    if (selectedSegmentOrdersToConvert.length === 0) {
      setSegmentConversionResultMessage("请勾选至少一个满足15章章纲完整条件的段纲进行提炼！");
      return;
    }

    const list = getSegmentOutlineEligibilityList();
    const segmentsToProcess = list.filter(item => selectedSegmentOrdersToConvert.includes(item.order));

    setIsConvertingChapterToSegment(true);
    setSegmentConversionResultMessage(null);
    let successCount = 0;
    let failCount = 0;

    const activeModel = customModels.find(m => m.id === activeModelId) || {
      id: 'gemini-3.5-flash',
      provider: 'gemini',
      modelName: 'gemini-3.5-flash',
      apiKey: '',
    };

    try {
      for (let i = 0; i < segmentsToProcess.length; i++) {
        const targetSeg = segmentsToProcess[i];
        setConvertingSegmentProgress({
          current: i + 1,
          total: segmentsToProcess.length,
          segmentTitle: targetSeg.title
        });
        setSegmentConversionStatusMap(prev => ({ ...prev, [targetSeg.order]: 'processing' }));

        try {
          const res = await fetch('/api/ai/convert-chapter-outlines-to-segment-outline', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              segmentTitle: targetSeg.title,
              startChapter: targetSeg.startChapter,
              endChapter: targetSeg.endChapter,
              chapterOutlines: targetSeg.chapters.map(c => ({
                order: c.order,
                title: c.title,
                outline: c.outline
              })),
              modelConfig: activeModel
            })
          });

          if (!res.ok) {
            const errData = await res.json();
            throw new Error(errData.error || '生成失败');
          }

          const data = await res.json();
          if (data.outline) {
            setBook(prevBook => {
              if (!prevBook) return prevBook;
              const currentVS = [...(prevBook.volumeSegments || [])];
              const existingIdx = currentVS.findIndex(vs => vs.order === targetSeg.order || vs.title.includes(`${targetSeg.startChapter}～${targetSeg.endChapter}`));

              if (existingIdx >= 0) {
                currentVS[existingIdx] = {
                  ...currentVS[existingIdx],
                  title: targetSeg.title,
                  outline: data.outline
                };
              } else {
                currentVS.push({
                  id: 'vs_' + Date.now() + '_' + targetSeg.order,
                  title: targetSeg.title,
                  outline: data.outline,
                  order: targetSeg.order
                });
              }

              currentVS.sort((a, b) => (a.order || 0) - (b.order || 0));
              const newBook = { ...prevBook, volumeSegments: currentVS };
              updateBookInStorage(newBook.id, newBook);
              return newBook;
            });

            deductQuota(data.outline.length || 1000);
            setSegmentConversionStatusMap(prev => ({ ...prev, [targetSeg.order]: 'done' }));
            successCount++;
          } else {
            throw new Error('未返回有效段纲内容');
          }
        } catch (err: any) {
          console.error(`Error converting segment ${targetSeg.title}:`, err);
          setSegmentConversionStatusMap(prev => ({ ...prev, [targetSeg.order]: 'failed' }));
          failCount++;
        }
      }

      setSegmentConversionResultMessage(
        `🎉 转换完成！已成功为 ${successCount} 个段纲提炼并写入标准化15字段纲（包含核心剧情、设定变化、主角属性变化、时间线、空间线，每段约800字）。` +
        (failCount > 0 ? `\n（其中 ${failCount} 个段纲转换失败，请检查网络或配置）` : '')
      );
    } catch (globalErr: any) {
      console.error('Global error converting chapters to segment outline:', globalErr);
      setSegmentConversionResultMessage(`转换过程发生异常：${globalErr.message || globalErr}`);
    } finally {
      setIsConvertingChapterToSegment(false);
      setConvertingSegmentProgress(null);
    }
  };

  // --- 导入卷纲 状态与处理逻辑 ---
  const [isImportVolumeOutlineModalOpen, setIsImportVolumeOutlineModalOpen] = useState(false);
  const [importVolumeOutlineText, setImportVolumeOutlineText] = useState('');

  const handleExecuteImportVolumeOutlines = () => {
    if (!book) return;
    if (!importVolumeOutlineText.trim()) {
      alert("请输入或粘贴需要导入的卷纲文本！");
      return;
    }
    const blocks = importVolumeOutlineText.split(/\n\s*(?=第\s*\d+\s*[~～-]\s*\d+\s*章|第\s*[一二三四五六七八九十\d]+\s*卷)/g).filter(b => b.trim());
    let currentV = [...(book.volumes || [])];
    let updatedCount = 0;
    let createdCount = 0;

    blocks.forEach((blk, idx) => {
      const trimmed = blk.trim();
      const firstLine = trimmed.split('\n')[0].trim();
      const content = trimmed.substring(firstLine.length).trim();
      const rangeMatch = firstLine.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
      let targetOrder = currentV.length + 1;
      if (rangeMatch) {
        const start = parseInt(rangeMatch[1], 10);
        targetOrder = Math.ceil(start / 90);
      }
      const existingIdx = currentV.findIndex(v => v.order === targetOrder);
      if (existingIdx >= 0) {
        currentV[existingIdx] = {
          ...currentV[existingIdx],
          title: formatVolumeTitle(targetOrder, firstLine),
          outline: content || currentV[existingIdx].outline
        };
        updatedCount++;
      } else {
        currentV.push({
          id: 'vol_' + Date.now() + '_' + idx,
          title: formatVolumeTitle(targetOrder, firstLine),
          outline: content,
          order: targetOrder
        });
        createdCount++;
      }
    });

    currentV.sort((a, b) => (a.order || 0) - (b.order || 0));
    updateBook({ volumes: currentV });
    setIsImportVolumeOutlineModalOpen(false);
    setImportVolumeOutlineText('');
    alert(`卷纲导入完成！已更新 ${updatedCount} 卷已有卷纲，新增 ${createdCount} 卷卷纲。`);
  };

  // --- 导入总纲 状态与处理逻辑 ---
  const [isImportGrandOutlineModalOpen, setIsImportGrandOutlineModalOpen] = useState(false);
  const [importGrandOutlineText, setImportGrandOutlineText] = useState('');

  const handleExecuteImportGrandOutlines = () => {
    if (!book) return;
    if (!importGrandOutlineText.trim()) {
      alert("请输入或粘贴需要导入的总纲文本！");
      return;
    }
    const blocks = importGrandOutlineText.split(/\n\s*(?=第\s*\d+\s*[~～-]\s*\d+\s*章|第\s*[一二三四五六七八九十\d]+\s*[总纲部篇]+)/g).filter(b => b.trim());
    let currentG = [...(book.grandOutlines || [])];
    let updatedCount = 0;
    let createdCount = 0;

    blocks.forEach((blk, idx) => {
      const trimmed = blk.trim();
      const firstLine = trimmed.split('\n')[0].trim();
      const content = trimmed.substring(firstLine.length).trim();
      const rangeMatch = firstLine.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
      let targetOrder = currentG.length + 1;
      if (rangeMatch) {
        const start = parseInt(rangeMatch[1], 10);
        targetOrder = Math.ceil(start / 1620);
      }
      const existingIdx = currentG.findIndex(g => g.order === targetOrder);
      if (existingIdx >= 0) {
        currentG[existingIdx] = {
          ...currentG[existingIdx],
          title: formatGrandTitle(targetOrder, firstLine),
          outline: content || currentG[existingIdx].outline
        };
        updatedCount++;
      } else {
        currentG.push({
          id: 'go_' + Date.now() + '_' + idx,
          title: formatGrandTitle(targetOrder, firstLine),
          outline: content,
          order: targetOrder
        });
        createdCount++;
      }
    });

    currentG.sort((a, b) => (a.order || 0) - (b.order || 0));
    updateBook({ grandOutlines: currentG });
    setIsImportGrandOutlineModalOpen(false);
    setImportGrandOutlineText('');
    alert(`总纲导入完成！已更新 ${updatedCount} 纲已有总纲，新增 ${createdCount} 纲总纲。`);
  };

  // --- 大纲转总纲 状态与处理逻辑 (每1620章一组，需满3个大纲) ---
  const [isConvertMacroToGrandModalOpen, setIsConvertMacroToGrandModalOpen] = useState(false);
  const [isConvertingMacroToGrand, setIsConvertingMacroToGrand] = useState(false);
  const [convertingGrandProgress, setConvertingGrandProgress] = useState<{ current: number; total: number; grandTitle: string } | null>(null);
  const [selectedGrandOrdersToConvert, setSelectedGrandOrdersToConvert] = useState<number[]>([]);
  const [grandConversionStatusMap, setGrandConversionStatusMap] = useState<Record<number, 'pending' | 'processing' | 'done' | 'failed'>>({});
  const [grandConversionResultMessage, setGrandConversionResultMessage] = useState<string | null>(null);
  const [expandedGrandOrders, setExpandedGrandOrders] = useState<number[]>([]);

  // 计算每1620章（3个大纲 / 18卷卷纲）一个总纲的完整性与生成资格
  const getGrandOutlineEligibilityList = () => {
    if (!book) return [];
    const totalChapters = (book.chapters || []).length;
    const totalMacros = (book.macroOutlines || []).length;
    const totalVolumes = (book.volumes || []).length;
    const maxChapters = Math.max(totalChapters, totalMacros * 540, totalVolumes * 90);
    const maxOrder = Math.max(1, Math.ceil(maxChapters / 1620));
    const grandsInfo = [];

    for (let k = 1; k <= maxOrder; k++) {
      const startCh = (k - 1) * 1620 + 1;
      const endCh = k * 1620;
      const title = `第${startCh}～${endCh}章`;

      const macroItems: { order: number; title: string; outline: string; hasSubstantiveOutline: boolean; charCount: number; exists: boolean; startChapter: number; endChapter: number }[] = [];
      let validCount = 0;

      for (let mIdx = 1; mIdx <= 3; mIdx++) {
        const macroOrder = (k - 1) * 3 + mIdx;
        const macroStartCh = (macroOrder - 1) * 540 + 1;
        const macroEndCh = macroOrder * 540;
        const macroDefaultTitle = `第${macroStartCh}～${macroEndCh}章`;

        const foundMacro = (book.macroOutlines || []).find(mo => mo.order === macroOrder || mo.title.includes(`${macroStartCh}～${macroEndCh}`));
        if (foundMacro) {
          const outlineTrimmed = (foundMacro.outline || '').trim();
          const hasSubstantive = outlineTrimmed.length >= 50;
          if (hasSubstantive) validCount++;
          macroItems.push({
            order: macroOrder,
            title: foundMacro.title || macroDefaultTitle,
            outline: foundMacro.outline || '',
            hasSubstantiveOutline: hasSubstantive,
            charCount: outlineTrimmed.length,
            exists: true,
            startChapter: macroStartCh,
            endChapter: macroEndCh
          });
        } else {
          macroItems.push({
            order: macroOrder,
            title: `${macroDefaultTitle} (未创建)`,
            outline: '',
            hasSubstantiveOutline: false,
            charCount: 0,
            exists: false,
            startChapter: macroStartCh,
            endChapter: macroEndCh
          });
        }
      }

      const isEligible = validCount === 3;
      const existingGrand = (book.grandOutlines || []).find(g => g.order === k || g.title.includes(`${startCh}～${endCh}`));

      grandsInfo.push({
        order: k,
        startChapter: startCh,
        endChapter: endCh,
        title,
        isEligible,
        validCount,
        totalCount: 3,
        macros: macroItems,
        existingOutline: existingGrand?.outline || ''
      });
    }

    return grandsInfo;
  };

  const handleOpenConvertMacroToGrandModal = () => {
    if (!book) return;
    setGrandConversionResultMessage(null);
    const list = getGrandOutlineEligibilityList();
    const defaultOrders = list.filter(item => item.isEligible && (!item.existingOutline || item.existingOutline.trim().length < 500)).map(item => item.order);
    setSelectedGrandOrdersToConvert(defaultOrders);

    const initialStatus: Record<number, 'pending' | 'processing' | 'done' | 'failed'> = {};
    list.forEach(item => {
      initialStatus[item.order] = 'pending';
    });
    setGrandConversionStatusMap(initialStatus);
    setIsConvertMacroToGrandModalOpen(true);
  };

  const handleStartConvertMacroToGrand = async () => {
    if (!book || isConvertingMacroToGrand) return;
    if (selectedGrandOrdersToConvert.length === 0) {
      setGrandConversionResultMessage("请勾选至少一个满足1620章完整大纲条件的总纲进行提炼！");
      return;
    }

    const list = getGrandOutlineEligibilityList();
    const grandsToProcess = list.filter(item => selectedGrandOrdersToConvert.includes(item.order));

    setIsConvertingMacroToGrand(true);
    setGrandConversionResultMessage(null);
    let successCount = 0;
    let failCount = 0;

    const activeModel = customModels.find(m => m.id === activeModelId) || {
      id: 'gemini-3.5-flash',
      provider: 'gemini',
      modelName: 'gemini-3.5-flash',
      apiKey: '',
    };

    try {
      for (let i = 0; i < grandsToProcess.length; i++) {
        const targetGrand = grandsToProcess[i];
        setConvertingGrandProgress({
          current: i + 1,
          total: grandsToProcess.length,
          grandTitle: targetGrand.title
        });
        setGrandConversionStatusMap(prev => ({ ...prev, [targetGrand.order]: 'processing' }));

        try {
          const res = await fetch('/api/ai/convert-macro-outlines-to-grand-outline', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              grandTitle: targetGrand.title,
              startChapter: targetGrand.startChapter,
              endChapter: targetGrand.endChapter,
              macroOutlines: targetGrand.macros.map(m => ({
                title: m.title,
                order: m.order,
                outline: m.outline
              })),
              modelConfig: activeModel
            })
          });

          if (!res.ok) {
            const errData = await res.json();
            throw new Error(errData.error || '生成失败');
          }

          const data = await res.json();
          if (data.outline) {
            setBook(prevBook => {
              if (!prevBook) return prevBook;
              const currentG = [...(prevBook.grandOutlines || [])];
              const existingIdx = currentG.findIndex(g => g.order === targetGrand.order || g.title.includes(`${targetGrand.startChapter}～${targetGrand.endChapter}`));

              if (existingIdx >= 0) {
                currentG[existingIdx] = {
                  ...currentG[existingIdx],
                  title: targetGrand.title,
                  outline: data.outline
                };
              } else {
                currentG.push({
                  id: 'go_' + Date.now() + '_' + targetGrand.order,
                  title: targetGrand.title,
                  outline: data.outline,
                  order: targetGrand.order
                });
              }

              currentG.sort((a, b) => (a.order || 0) - (b.order || 0));
              const newBook = { ...prevBook, grandOutlines: currentG };
              updateBookInStorage(newBook.id, newBook);
              return newBook;
            });

            deductQuota(data.outline.length || 1500);
            setGrandConversionStatusMap(prev => ({ ...prev, [targetGrand.order]: 'done' }));
            successCount++;
          } else {
            throw new Error('未返回有效总纲内容');
          }
        } catch (err: any) {
          console.error(`Error converting grand outline ${targetGrand.title}:`, err);
          setGrandConversionStatusMap(prev => ({ ...prev, [targetGrand.order]: 'failed' }));
          failCount++;
        }
      }

      setGrandConversionResultMessage(
        `🎉 转换完成！已成功为 ${successCount} 个总纲提炼并写入标准化1620章总纲（包含核心剧情、设定变化、男主属性变化、时间线、空间线，每纲约1500~2000字）。` +
        (failCount > 0 ? `\n（其中 ${failCount} 个总纲转换失败，请检查网络或配置）` : '')
      );
    } catch (globalErr: any) {
      console.error('Global error converting macros to grand outline:', globalErr);
      setGrandConversionResultMessage(`转换过程发生异常：${globalErr.message || globalErr}`);
    } finally {
      setIsConvertingMacroToGrand(false);
      setConvertingGrandProgress(null);
    }
  };

  // --- 导入大纲 状态与处理逻辑 ---
  const [isImportMacroOutlineModalOpen, setIsImportMacroOutlineModalOpen] = useState(false);
  const [importMacroOutlineText, setImportMacroOutlineText] = useState('');

  const handleExecuteImportMacroOutlines = () => {
    if (!book) return;
    if (!importMacroOutlineText.trim()) {
      alert("请输入或粘贴需要导入的大纲文本！");
      return;
    }
    const blocks = importMacroOutlineText.split(/\n\s*(?=第\s*\d+\s*[~～-]\s*\d+\s*章|第\s*[一二三四五六七八九十\d]+\s*[大篇篇章部纲]+)/g).filter(b => b.trim());
    let currentM = [...(book.macroOutlines || [])];
    let updatedCount = 0;
    let createdCount = 0;

    blocks.forEach((blk, idx) => {
      const trimmed = blk.trim();
      const firstLine = trimmed.split('\n')[0].trim();
      const content = trimmed.substring(firstLine.length).trim();
      const rangeMatch = firstLine.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
      let targetOrder = currentM.length + 1;
      if (rangeMatch) {
        const start = parseInt(rangeMatch[1], 10);
        targetOrder = Math.ceil(start / 540);
      }
      const existingIdx = currentM.findIndex(m => m.order === targetOrder);
      if (existingIdx >= 0) {
        currentM[existingIdx] = {
          ...currentM[existingIdx],
          title: formatMacroTitle(targetOrder, firstLine),
          outline: content || currentM[existingIdx].outline
        };
        updatedCount++;
      } else {
        currentM.push({
          id: 'mo_' + Date.now() + '_' + idx,
          title: formatMacroTitle(targetOrder, firstLine),
          outline: content,
          order: targetOrder
        });
        createdCount++;
      }
    });

    currentM.sort((a, b) => (a.order || 0) - (b.order || 0));
    updateBook({ macroOutlines: currentM });
    setIsImportMacroOutlineModalOpen(false);
    setImportMacroOutlineText('');
    alert(`大纲导入完成！已更新 ${updatedCount} 篇已有大纲，新增 ${createdCount} 篇大纲。`);
  };

  // --- 卷纲转大纲 状态与处理逻辑 (每540章一组，需满6个卷纲) ---
  const [isConvertVolumeToMacroModalOpen, setIsConvertVolumeToMacroModalOpen] = useState(false);
  const [isConvertingVolumeToMacro, setIsConvertingVolumeToMacro] = useState(false);
  const [convertingMacroProgress, setConvertingMacroProgress] = useState<{ current: number; total: number; macroTitle: string } | null>(null);
  const [selectedMacroOrdersToConvert, setSelectedMacroOrdersToConvert] = useState<number[]>([]);
  const [macroConversionStatusMap, setMacroConversionStatusMap] = useState<Record<number, 'pending' | 'processing' | 'done' | 'failed'>>({});
  const [macroConversionResultMessage, setMacroConversionResultMessage] = useState<string | null>(null);
  const [expandedMacroOrders, setExpandedMacroOrders] = useState<number[]>([]);

  // 计算每540章（6个卷纲）一个大纲的完整性与生成资格
  const getMacroOutlineEligibilityList = () => {
    if (!book) return [];
    const totalChapters = (book.chapters || []).length;
    const totalVolumes = (book.volumes || []).length;
    const maxChapters = Math.max(totalChapters, totalVolumes * 90);
    const maxOrder = Math.max(1, Math.ceil(maxChapters / 540));
    const macrosInfo = [];

    for (let k = 1; k <= maxOrder; k++) {
      const startCh = (k - 1) * 540 + 1;
      const endCh = k * 540;
      const title = `第${startCh}～${endCh}章`;

      // 每一大纲由6个90章卷纲组成 (卷纲序号从 (k-1)*6 + 1 到 k*6)
      const volumeItems: { order: number; title: string; outline: string; hasSubstantiveOutline: boolean; charCount: number; exists: boolean; startChapter: number; endChapter: number }[] = [];
      let validCount = 0;

      for (let vIdx = 1; vIdx <= 6; vIdx++) {
        const volOrder = (k - 1) * 6 + vIdx;
        const volStartCh = (volOrder - 1) * 90 + 1;
        const volEndCh = volOrder * 90;
        const volDefaultTitle = `第${volStartCh}～${volEndCh}章`;

        const foundVol = (book.volumes || []).find(v => v.order === volOrder || v.title.includes(`${volStartCh}～${volEndCh}`));
        if (foundVol) {
          const outlineTrimmed = (foundVol.outline || '').trim();
          const hasSubstantive = outlineTrimmed.length >= 50;
          if (hasSubstantive) validCount++;
          volumeItems.push({
            order: volOrder,
            title: foundVol.title || volDefaultTitle,
            outline: foundVol.outline || '',
            hasSubstantiveOutline: hasSubstantive,
            charCount: outlineTrimmed.length,
            exists: true,
            startChapter: volStartCh,
            endChapter: volEndCh
          });
        } else {
          volumeItems.push({
            order: volOrder,
            title: `${volDefaultTitle} (未创建)`,
            outline: '',
            hasSubstantiveOutline: false,
            charCount: 0,
            exists: false,
            startChapter: volStartCh,
            endChapter: volEndCh
          });
        }
      }

      const isEligible = validCount === 6;
      const existingMacro = (book.macroOutlines || []).find(m => m.order === k || m.title.includes(`${startCh}～${endCh}`));

      macrosInfo.push({
        order: k,
        startChapter: startCh,
        endChapter: endCh,
        title,
        isEligible,
        validCount,
        totalCount: 6,
        volumes: volumeItems,
        existingOutline: existingMacro?.outline || ''
      });
    }

    return macrosInfo;
  };

  const handleOpenConvertVolumeToMacroModal = () => {
    if (!book) return;
    setMacroConversionResultMessage(null);
    const list = getMacroOutlineEligibilityList();
    const defaultOrders = list.filter(item => item.isEligible && (!item.existingOutline || item.existingOutline.trim().length < 500)).map(item => item.order);
    setSelectedMacroOrdersToConvert(defaultOrders);

    const initialStatus: Record<number, 'pending' | 'processing' | 'done' | 'failed'> = {};
    list.forEach(item => {
      initialStatus[item.order] = 'pending';
    });
    setMacroConversionStatusMap(initialStatus);
    setIsConvertVolumeToMacroModalOpen(true);
  };

  const handleStartConvertVolumeToMacro = async () => {
    if (!book || isConvertingVolumeToMacro) return;
    if (selectedMacroOrdersToConvert.length === 0) {
      setMacroConversionResultMessage("请勾选至少一个满足540章完整卷纲条件的大纲进行提炼！");
      return;
    }

    const list = getMacroOutlineEligibilityList();
    const macrosToProcess = list.filter(item => selectedMacroOrdersToConvert.includes(item.order));

    setIsConvertingVolumeToMacro(true);
    setMacroConversionResultMessage(null);
    let successCount = 0;
    let failCount = 0;

    const activeModel = customModels.find(m => m.id === activeModelId) || {
      id: 'gemini-3.5-flash',
      provider: 'gemini',
      modelName: 'gemini-3.5-flash',
      apiKey: '',
    };

    try {
      for (let i = 0; i < macrosToProcess.length; i++) {
        const targetMacro = macrosToProcess[i];
        setConvertingMacroProgress({
          current: i + 1,
          total: macrosToProcess.length,
          macroTitle: targetMacro.title
        });
        setMacroConversionStatusMap(prev => ({ ...prev, [targetMacro.order]: 'processing' }));

        try {
          const res = await fetch('/api/ai/convert-volume-outlines-to-macro-outline', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              macroTitle: targetMacro.title,
              startChapter: targetMacro.startChapter,
              endChapter: targetMacro.endChapter,
              volumeOutlines: targetMacro.volumes.map(v => ({
                title: v.title,
                order: v.order,
                outline: v.outline
              })),
              modelConfig: activeModel
            })
          });

          if (!res.ok) {
            const errData = await res.json();
            throw new Error(errData.error || '生成失败');
          }

          const data = await res.json();
          if (data.outline) {
            setBook(prevBook => {
              if (!prevBook) return prevBook;
              const currentM = [...(prevBook.macroOutlines || [])];
              const existingIdx = currentM.findIndex(m => m.order === targetMacro.order || m.title.includes(`${targetMacro.startChapter}～${targetMacro.endChapter}`));

              if (existingIdx >= 0) {
                currentM[existingIdx] = {
                  ...currentM[existingIdx],
                  title: targetMacro.title,
                  outline: data.outline
                };
              } else {
                currentM.push({
                  id: 'mo_' + Date.now() + '_' + targetMacro.order,
                  title: targetMacro.title,
                  outline: data.outline,
                  order: targetMacro.order
                });
              }

              currentM.sort((a, b) => (a.order || 0) - (b.order || 0));
              const newBook = { ...prevBook, macroOutlines: currentM };
              updateBookInStorage(newBook.id, newBook);
              return newBook;
            });

            deductQuota(data.outline.length || 1200);
            setMacroConversionStatusMap(prev => ({ ...prev, [targetMacro.order]: 'done' }));
            successCount++;
          } else {
            throw new Error('未返回有效大纲内容');
          }
        } catch (err: any) {
          console.error(`Error converting macro outline ${targetMacro.title}:`, err);
          setMacroConversionStatusMap(prev => ({ ...prev, [targetMacro.order]: 'failed' }));
          failCount++;
        }
      }

      setMacroConversionResultMessage(
        `🎉 转换完成！已成功为 ${successCount} 个大纲提炼并写入标准化540章大纲（包含核心剧情、设定变化、男主属性变化、时间线、空间线，每纲约1200~1500字）。` +
        (failCount > 0 ? `\n（其中 ${failCount} 个大纲转换失败，请检查网络或配置）` : '')
      );
    } catch (globalErr: any) {
      console.error('Global error converting volumes to macro outline:', globalErr);
      setMacroConversionResultMessage(`转换过程发生异常：${globalErr.message || globalErr}`);
    } finally {
      setIsConvertingVolumeToMacro(false);
      setConvertingMacroProgress(null);
    }
  };

  // --- 段纲转卷纲 状态与处理逻辑 (每90章一组，需满6个段纲) ---
  const [isConvertSegmentToVolumeModalOpen, setIsConvertSegmentToVolumeModalOpen] = useState(false);
  const [isConvertingSegmentToVolume, setIsConvertingSegmentToVolume] = useState(false);
  const [convertingVolumeProgress, setConvertingVolumeProgress] = useState<{ current: number; total: number; volumeTitle: string } | null>(null);
  const [selectedVolumeOrdersToConvert, setSelectedVolumeOrdersToConvert] = useState<number[]>([]);
  const [volumeConversionStatusMap, setVolumeConversionStatusMap] = useState<Record<number, 'pending' | 'processing' | 'done' | 'failed'>>({});
  const [volumeConversionResultMessage, setVolumeConversionResultMessage] = useState<string | null>(null);
  const [expandedVolumeOrders, setExpandedVolumeOrders] = useState<number[]>([]);

  // 计算每90章（6个段纲）一个卷纲的完整性与生成资格
  const getVolumeOutlineEligibilityList = () => {
    if (!book) return [];
    const totalChapters = (book.chapters || []).length;
    const totalSegments = (book.volumeSegments || []).length;
    const maxChapters = Math.max(totalChapters, totalSegments * 15);
    const maxOrder = Math.max(1, Math.ceil(maxChapters / 90));
    const volumesInfo = [];

    for (let k = 1; k <= maxOrder; k++) {
      const startCh = (k - 1) * 90 + 1;
      const endCh = k * 90;
      const title = `第${startCh}～${endCh}章`;

      // 每一卷由6个15字段纲组成 (段纲序号从 (k-1)*6 + 1 到 k*6)
      const segmentItems: { order: number; title: string; outline: string; hasSubstantiveOutline: boolean; charCount: number; exists: boolean; startChapter: number; endChapter: number }[] = [];
      let validCount = 0;

      for (let sIdx = 1; sIdx <= 6; sIdx++) {
        const segOrder = (k - 1) * 6 + sIdx;
        const segStartCh = (segOrder - 1) * 15 + 1;
        const segEndCh = segOrder * 15;
        const segDefaultTitle = `第${segStartCh}～${segEndCh}章`;

        const foundSeg = (book.volumeSegments || []).find(vs => vs.order === segOrder || vs.title.includes(`${segStartCh}～${segEndCh}`));
        if (foundSeg) {
          const outlineTrimmed = (foundSeg.outline || '').trim();
          // 段纲内容实质性检查 (有实质字数)
          const hasSubstantive = outlineTrimmed.length >= 50;
          if (hasSubstantive) validCount++;
          segmentItems.push({
            order: segOrder,
            title: foundSeg.title || segDefaultTitle,
            outline: foundSeg.outline || '',
            hasSubstantiveOutline: hasSubstantive,
            charCount: outlineTrimmed.length,
            exists: true,
            startChapter: segStartCh,
            endChapter: segEndCh
          });
        } else {
          segmentItems.push({
            order: segOrder,
            title: `${segDefaultTitle} (未创建)`,
            outline: '',
            hasSubstantiveOutline: false,
            charCount: 0,
            exists: false,
            startChapter: segStartCh,
            endChapter: segEndCh
          });
        }
      }

      // 严格规则：每一个卷纲都包括每90章（不满90章/缺少6段段纲不生成）
      const isEligible = validCount === 6;
      const existingVol = (book.volumes || []).find(v => v.order === k || v.title.includes(`${startCh}～${endCh}`));

      volumesInfo.push({
        order: k,
        startChapter: startCh,
        endChapter: endCh,
        title,
        isEligible,
        validCount,
        totalCount: 6,
        segments: segmentItems,
        existingOutline: existingVol?.outline || ''
      });
    }

    return volumesInfo;
  };

  const handleOpenConvertSegmentToVolumeModal = () => {
    if (!book) return;
    setVolumeConversionResultMessage(null);
    const list = getVolumeOutlineEligibilityList();
    // 默认勾选：满足90章(6段段纲)条件且【卷纲为空或字数不达标(<500字)】的卷纲
    const defaultOrders = list.filter(item => item.isEligible && (!item.existingOutline || item.existingOutline.trim().length < 500)).map(item => item.order);
    setSelectedVolumeOrdersToConvert(defaultOrders);

    const initialStatus: Record<number, 'pending' | 'processing' | 'done' | 'failed'> = {};
    list.forEach(item => {
      initialStatus[item.order] = 'pending';
    });
    setVolumeConversionStatusMap(initialStatus);
    setIsConvertSegmentToVolumeModalOpen(true);
  };

  const handleStartConvertSegmentToVolume = async () => {
    if (!book) return;
    if (isConvertingSegmentToVolume) return;
    if (selectedVolumeOrdersToConvert.length === 0) {
      setVolumeConversionResultMessage("请勾选至少一个满足90章完整段纲条件的卷纲进行提炼！");
      return;
    }

    const list = getVolumeOutlineEligibilityList();
    const volumesToProcess = list.filter(item => selectedVolumeOrdersToConvert.includes(item.order));

    setIsConvertingSegmentToVolume(true);
    setVolumeConversionResultMessage(null);
    let successCount = 0;
    let failCount = 0;

    const activeModel = customModels.find(m => m.id === activeModelId) || {
      id: 'gemini-3.5-flash',
      provider: 'gemini',
      modelName: 'gemini-3.5-flash',
      apiKey: '',
    };

    try {
      for (let i = 0; i < volumesToProcess.length; i++) {
        const targetVol = volumesToProcess[i];
        setConvertingVolumeProgress({
          current: i + 1,
          total: volumesToProcess.length,
          volumeTitle: targetVol.title
        });
        setVolumeConversionStatusMap(prev => ({ ...prev, [targetVol.order]: 'processing' }));

        try {
          const res = await fetch('/api/ai/convert-segment-outlines-to-volume-outline', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              volumeTitle: targetVol.title,
              startChapter: targetVol.startChapter,
              endChapter: targetVol.endChapter,
              segmentOutlines: targetVol.segments.map(s => ({
                title: s.title,
                order: s.order,
                outline: s.outline
              })),
              modelConfig: activeModel
            })
          });

          if (!res.ok) {
            const errData = await res.json();
            throw new Error(errData.error || '生成失败');
          }

          const data = await res.json();
          if (data.outline) {
            setBook(prevBook => {
              if (!prevBook) return prevBook;
              const currentV = [...(prevBook.volumes || [])];
              const existingIdx = currentV.findIndex(v => v.order === targetVol.order || v.title.includes(`${targetVol.startChapter}～${targetVol.endChapter}`));

              if (existingIdx >= 0) {
                currentV[existingIdx] = {
                  ...currentV[existingIdx],
                  title: targetVol.title,
                  outline: data.outline
                };
              } else {
                currentV.push({
                  id: 'vol_' + Date.now() + '_' + targetVol.order,
                  title: targetVol.title,
                  outline: data.outline,
                  order: targetVol.order
                });
              }

              currentV.sort((a, b) => (a.order || 0) - (b.order || 0));
              const newBook = { ...prevBook, volumes: currentV };
              updateBookInStorage(newBook.id, newBook);
              return newBook;
            });

            deductQuota(data.outline.length || 1000);
            setVolumeConversionStatusMap(prev => ({ ...prev, [targetVol.order]: 'done' }));
            successCount++;
          } else {
            throw new Error('未返回有效卷纲内容');
          }
        } catch (err: any) {
          console.error(`Error converting volume ${targetVol.title}:`, err);
          setVolumeConversionStatusMap(prev => ({ ...prev, [targetVol.order]: 'failed' }));
          failCount++;
        }
      }

      setVolumeConversionResultMessage(
        `🎉 转换完成！已成功为 ${successCount} 个卷纲提炼并写入标准化90章卷纲（包含核心剧情、设定变化、男主属性变化、时间线、空间线，每卷约1000字）。` +
        (failCount > 0 ? `\n（其中 ${failCount} 个卷纲转换失败，请检查网络或配置）` : '')
      );
    } catch (globalErr: any) {
      console.error('Global error converting segments to volume outline:', globalErr);
      setVolumeConversionResultMessage(`转换过程发生异常：${globalErr.message || globalErr}`);
    } finally {
      setIsConvertingSegmentToVolume(false);
      setConvertingVolumeProgress(null);
    }
  };

  const [isRefineModalOpen, setIsRefineModalOpen] = useState(false);
  const [isResizeModalOpen, setIsResizeModalOpen] = useState(false);

  // Long press for Refine Button
  const refinePressTimer = useRef<any>(null);
  const isRefineLongPressed = useRef(false);

  const startRefinePress = (e: any) => {
    if (e && 'button' in e && e.button !== 0) return;
    isRefineLongPressed.current = false;
    refinePressTimer.current = setTimeout(() => {
      isRefineLongPressed.current = true;
      setIsRefineModalOpen(true);
      try {
        if (navigator && navigator.vibrate) {
          navigator.vibrate(60);
        }
      } catch (err) {
        console.warn('Vibration failed', err);
      }
    }, 600);
  };

  const endRefinePress = () => {
    if (refinePressTimer.current) {
      clearTimeout(refinePressTimer.current);
      refinePressTimer.current = null;
    }
  };

  const dealRefineClick = (e: any) => {
    if (isRefineLongPressed.current) {
      if (e) {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
      }
      isRefineLongPressed.current = false;
      return;
    }
    refineChapterContent();
  };

  // Long press for Resize Button
  const resizePressTimer = useRef<any>(null);
  const isResizeLongPressed = useRef(false);

  const startResizePress = (e: any) => {
    if (e && 'button' in e && e.button !== 0) return;
    isResizeLongPressed.current = false;
    resizePressTimer.current = setTimeout(() => {
      isResizeLongPressed.current = true;
      setIsResizeModalOpen(true);
      try {
        if (navigator && navigator.vibrate) {
          navigator.vibrate(60);
        }
      } catch (err) {
        console.warn('Vibration failed', err);
      }
    }, 600);
  };

  const endResizePress = () => {
    if (resizePressTimer.current) {
      clearTimeout(resizePressTimer.current);
      resizePressTimer.current = null;
    }
  };

  const dealResizeClick = (e: any) => {
    if (isResizeLongPressed.current) {
      if (e) {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
      }
      isResizeLongPressed.current = false;
      return;
    }
    resizeChapterContent();
  };

  // Long press for Audit Button ("安")
  const auditPressTimer = useRef<any>(null);
  const isAuditLongPressed = useRef(false);

  const startAuditPress = (e: any) => {
    if (e && 'button' in e && e.button !== 0) return;
    isAuditLongPressed.current = false;
    auditPressTimer.current = setTimeout(() => {
      isAuditLongPressed.current = true;
      setIsAuditPromptModalOpen(true);
      try {
        if (navigator && navigator.vibrate) {
          navigator.vibrate(60);
        }
      } catch (err) {
        console.warn('Vibration failed', err);
      }
    }, 600);
  };

  const endAuditPress = () => {
    if (auditPressTimer.current) {
      clearTimeout(auditPressTimer.current);
      auditPressTimer.current = null;
    }
  };

  const dealAuditClick = (e: any) => {
    if (isAuditLongPressed.current) {
      if (e) {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
      }
      isAuditLongPressed.current = false;
      return;
    }
    openAuditModalAndStart();
  };

  const openAuditModalAndStart = async () => {
    if (!book) return;
    const currentChapter = book.chapters[currentChapterIndex];
    if (!currentChapter || !currentChapter.content || !currentChapter.content.trim()) {
      alert('本章尚无正文，无法进行内容审核。请先输入或生成正文。');
      return;
    }

    setIsAuditModalOpen(true);
    setAuditProblems('');
    setAuditRevisedContent('');
    setIsAuditFinished(false);
    setIsAuditLoading(true);

    if (auditAbortController.current) {
      auditAbortController.current.abort();
    }
    auditAbortController.current = new AbortController();

    try {
      const response = await fetch('/api/ai/audit-chapter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: auditAbortController.current.signal,
        body: JSON.stringify({
          content: currentChapter.content,
          auditPrompt: auditPrompt,
          modelConfig: activeModel
        })
      });

      if (!response.ok) {
        let errorMsg = `审核失败 (${response.status})`;
        try {
          const errorData = await response.json();
          if (errorData.error) errorMsg = errorData.error;
        } catch (e) {}
        throw new Error(errorMsg);
      }

      const data = await response.json();
      deductQuota(3500);

      setAuditProblems(data.problems || '未发现明显逻辑硬伤或违规问题。');
      setAuditRevisedContent(data.revisedContent || currentChapter.content);
      setIsAuditFinished(true);
    } catch (err: any) {
      if (err.name === 'AbortError') {
        console.log('Audit request aborted by user');
        return;
      }
      console.error('Audit Error:', err);
      setAuditProblems(`❌ 审核过程发生错误：${err.message || err}`);
      setAuditRevisedContent(currentChapter.content);
      setIsAuditFinished(false);
    } finally {
      setIsAuditLoading(false);
    }
  };

  const handleAuditExit = () => {
    if (!isAuditFinished) {
      // If generation hasn't finished, exit without altering original content
      if (auditAbortController.current) {
        auditAbortController.current.abort();
      }
      setIsAuditModalOpen(false);
      return;
    }

    // If finished, applying the revised text to current chapter
    if (book && book.chapters[currentChapterIndex]) {
      pushToHistory(book);
      const updatedChapters = [...book.chapters];
      updatedChapters[currentChapterIndex] = {
        ...book.chapters[currentChapterIndex],
        content: auditRevisedContent
      };
      updateBook({
        chapters: updatedChapters
      });
    }
    setIsAuditModalOpen(false);
  };

  const handleAuditExitWithoutChanges = () => {
    // Exit without modifying original chapter content
    setIsAuditModalOpen(false);
  };

  const renderSyncChapterConfig = () => {
    if (!book) return null;
    return (
      <div className="bg-indigo-50/50 border border-indigo-100 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 shadow-sm select-none">
        <div className="flex items-start gap-2.5">
          <div className="p-2 bg-indigo-100 rounded-xl text-indigo-600 mt-0.5">
            <CheckCircle2 className="w-4.5 h-4.5" />
          </div>
          <div>
            <h4 className="text-sm font-black text-gray-800 flex items-center gap-2">
              设定与正文同步刻度
              <span className="px-1.5 py-0.5 bg-indigo-100 rounded text-[10px] text-indigo-700 font-extrabold animate-pulse">
                Chapter Sync
              </span>
            </h4>
            <p className="text-[11.5px] text-gray-500 mt-0.5 max-w-xl leading-normal">
              标记当前设定卡、大纲及人设物品已完全同步到了哪一章。在进行 <strong>AI 设定梳理</strong> 或 <strong>一键续写</strong> 时，AI 绝对不会从已同步章节中重复提炼修改设定内容，防止信息冗余。
            </p>
          </div>
        </div>
        
        <div className="flex items-center gap-2 shrink-0 bg-white border border-gray-200 p-1.5 rounded-xl shadow-xs self-stretch sm:self-auto justify-between">
          <span className="text-xs font-bold text-gray-650 px-1 whitespace-nowrap">已同步至:</span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => {
                const prevVal = book.lastSyncedChapter || 0;
                updateBook({ lastSyncedChapter: Math.max(0, prevVal - 1) });
              }}
              className="w-6 h-6 flex items-center justify-center bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded-lg text-xs font-black text-gray-600 active:scale-90 transition-all cursor-pointer"
              title="减小同步章数"
            >
              -
            </button>
            <select
              value={book.lastSyncedChapter || 0}
              onChange={(e) => {
                const val = parseInt(e.target.value) || 0;
                updateBook({ lastSyncedChapter: val });
              }}
              className="bg-transparent text-xs font-black text-indigo-700 border-none focus:ring-0 px-2 cursor-pointer outline-none min-w-[70px] text-center"
            >
              <option value={0}>未开始同步</option>
              {book.chapters.map((ch, idx) => (
                <option key={ch.id} value={ch.order || (idx + 1)}>
                  第{ch.order || (idx + 1)}章: {ch.title}
                </option>
              ))}
            </select>
            <button
              onClick={() => {
                const prevVal = book.lastSyncedChapter || 0;
                const maxVal = book.chapters.length;
                updateBook({ lastSyncedChapter: Math.min(maxVal, prevVal + 1) });
              }}
              className="w-6 h-6 flex items-center justify-center bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded-lg text-xs font-black text-gray-600 active:scale-90 transition-all cursor-pointer"
              title="增加同步章数"
            >
              +
            </button>
          </div>
        </div>
      </div>
    );
  };

  const [generationStep, setGenerationStep] = useState<'idle' | 'pre' | 'body' | 'post'>('idle');
  const [bookHistory, setBookHistory] = useState<Book[]>([]);
  const [bookRedoHistory, setBookRedoHistory] = useState<Book[]>([]);
  const [undoToastMessage, setUndoToastMessage] = useState<string | null>(null);
  const undoToastTimeoutRef = useRef<any>(null);
  const lastTypingHistoryTimeRef = useRef<number>(0);

  const [isFullscreen, setIsFullscreen] = useState(false);

  const [activeAuthorStatementEditor, setActiveAuthorStatementEditor] = useState<{
    type: 'constitution' | 'character' | 'item' | 'fullOutline';
    characterId?: string;
    itemId?: string;
    title: string;
    currentStatement: string;
  } | null>(null);

  const triggerAuthorStatementLongPress = (type: 'constitution' | 'character' | 'item' | 'fullOutline', id?: string, titleName?: string) => {
    if (!book) return;
    let value = '';
    let displayTitle = '';
    if (type === 'constitution') {
      value = book.constitutionAuthorStatement || '';
      displayTitle = '最核心宪章';
    } else if (type === 'fullOutline') {
      value = book.fullOutlineAuthorStatement || '';
      displayTitle = '全书大纲';
    } else if (type === 'character') {
      const char = book.characters.find(c => c.id === id);
      value = char?.authorStatement || '';
      displayTitle = `人设 - ${titleName || char?.name || ''}`;
    } else if (type === 'item') {
      const item = (book.items || []).find(i => i.id === id);
      value = item?.authorStatement || '';
      displayTitle = `物品/法宝 - ${titleName || item?.name || ''}`;
    }
    setActiveAuthorStatementEditor({
      type,
      characterId: type === 'character' ? id : undefined,
      itemId: type === 'item' ? id : undefined,
      title: displayTitle,
      currentStatement: value
    });
  };

  const getAuthorStatementLongPressProps = (type: 'constitution' | 'character' | 'item' | 'fullOutline', id?: string, titleName?: string) => {
    let timerId: any = null;
    const start = (e: any) => {
      if (e && 'button' in e && e.button !== 0) return;
      if (timerId) clearTimeout(timerId);
      timerId = setTimeout(() => {
        triggerAuthorStatementLongPress(type, id, titleName);
        try {
          if (navigator && navigator.vibrate) {
            navigator.vibrate(60);
          }
        } catch (_) {}
      }, 600);
    };
    const end = () => {
      if (timerId) {
        clearTimeout(timerId);
        timerId = null;
      }
    };
    return {
      onTouchStart: start,
      onTouchEnd: end,
      onMouseDown: start,
      onMouseUp: end,
      onMouseLeave: end
    };
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch((err) => {
          console.warn("Fullscreen error:", err);
        });
      } else {
        if (document.exitFullscreen) {
          document.exitFullscreen();
        }
      }
    } catch (e) {
      console.warn("Fullscreen toggle exception:", e);
    }
  };

  const showUndoToast = (msg: string) => {
    if (undoToastTimeoutRef.current) clearTimeout(undoToastTimeoutRef.current);
    setUndoToastMessage(msg);
    undoToastTimeoutRef.current = setTimeout(() => {
      setUndoToastMessage(null);
    }, 2000);
  };

  const pushToHistory = (currentState: Book) => {
    if (!currentState) return;
    const cloned = JSON.parse(JSON.stringify(currentState));
    setBookHistory(prev => {
      if (prev.length > 0) {
        const last = prev[prev.length - 1];
        if (JSON.stringify(last) === JSON.stringify(cloned)) {
          return prev;
        }
      }
      // 记录100步之前的改动版本
      return [...prev, cloned].slice(-100);
    });
    // 用户产生新的主动编辑操作，后续前进分支失效，清空前进栈
    setBookRedoHistory([]);
  };

  // 点击即可撤回一步，无需长按蓄力判定
  const triggerUndo = () => {
    if (isGenerating || isOptimizing) return;
    if (!book) return;
    setBookHistory(prev => {
      if (prev.length === 0) {
        showUndoToast("暂无改动历史可撤回");
        return prev;
      }
      const newHistory = [...prev];
      const previousState = newHistory.pop();
      if (previousState) {
        // 将当前状态存入前进历史栈 (记录100步之后历史版本)
        const currentCloned = JSON.parse(JSON.stringify(book));
        setBookRedoHistory(redoPrev => [...redoPrev, currentCloned].slice(-100));

        setBook(previousState);
        try {
          updateBookInStorage(bookId, previousState);
        } catch (e) {
          console.warn("Storage update handled during Undo:", e);
        }

        // 预防章节下标越界
        if (currentChapterIndex >= (previousState.chapters?.length || 0)) {
          setCurrentChapterIndex(Math.max(0, (previousState.chapters?.length || 1) - 1));
        }

        showUndoToast(`已撤回一步（历史记录剩余 ${newHistory.length} 步）`);
      }
      return newHistory;
    });
  };

  // 点击即可前进一步，无需长按蓄力判定，记录100步之后历史版本
  const triggerRedo = () => {
    if (isGenerating || isOptimizing) return;
    if (!book) return;
    setBookRedoHistory(prev => {
      if (prev.length === 0) {
        showUndoToast("暂无改动历史可前进");
        return prev;
      }
      const newRedo = [...prev];
      const nextState = newRedo.pop();
      if (nextState) {
        // 将当前状态存入撤回栈，以便再次撤回 (最多保留100步)
        const currentCloned = JSON.parse(JSON.stringify(book));
        setBookHistory(histPrev => [...histPrev, currentCloned].slice(-100));

        setBook(nextState);
        try {
          updateBookInStorage(bookId, nextState);
        } catch (e) {
          console.warn("Storage update handled during Redo:", e);
        }

        // 预防章节下标越界
        if (currentChapterIndex >= (nextState.chapters?.length || 0)) {
          setCurrentChapterIndex(Math.max(0, (nextState.chapters?.length || 1) - 1));
        }

        showUndoToast(`已前进一步（前进记录剩余 ${newRedo.length} 步）`);
      }
      return newRedo;
    });
  };

  const handleBodyTextChange = (newText: string) => {
    if (!book) return;
    const now = Date.now();
    // 当开始新一轮输入（与上次输入间隔超过1.2秒）时，先将输入前的版本压入撤回历史
    if (now - lastTypingHistoryTimeRef.current > 1200) {
      pushToHistory(book);
    }
    lastTypingHistoryTimeRef.current = now;

    const currentChs = book.chapters || [];
    if (!currentChs[currentChapterIndex]) return;

    const updated = [...currentChs];
    updated[currentChapterIndex] = {
      ...updated[currentChapterIndex],
      content: newText
    };
    // skipHistory: true 避免打字过程中的每个字母都重复无意义地深拷贝压栈
    updateBook({ chapters: updated }, false, true);
  };

  useEffect(() => {
    const syncBooks = getStoredBooksSync();
    const foundSync = syncBooks.find((b: Book) => b.id === bookId);
    if (foundSync) {
      if (!foundSync.continuePrompt) {
        foundSync.continuePrompt = '你是一个网络小说续写大师。请根据小说现有的核心设定（宪章、大纲、主角、物品及前面章节正文内容），在不吃设定、保证人设和战力不崩坏的前提下，构思最新章节的详细单章大纲及后续高分正文，实现流畅、无缝的剧情续写过渡。';
      }
      if (foundSync.previousStorySummary === undefined) {
        foundSync.previousStorySummary = '';
      }
      setBook(foundSync);
    }

    loadStoredBooksAsync().then(loadedBooks => {
      const found = loadedBooks.find((b: Book) => b.id === bookId);
      if (found) {
        if (!found.continuePrompt) {
          found.continuePrompt = '你是一个网络小说续写大师。请根据小说现有的核心设定（宪章、大纲、主角、物品及前面章节正文内容），在不吃设定、保证人设和战力不崩坏的前提下，构思最新章节的详细单章大纲及后续高分正文，实现流畅、无缝的剧情续写过渡。';
        }
        if (found.previousStorySummary === undefined) {
          found.previousStorySummary = '';
        }
        setBook(found);
      }
    });
  }, [bookId]);

  const applySmartTextMerge = (currentText: string, newText: string | any): string => {
    if (!currentText) return (typeof newText === 'string' ? newText : '');
    if (!newText || typeof newText !== 'string') return currentText;

    const trimmedNew = newText.trim();
    const trimmedCurrent = currentText.trim();
    
    if (trimmedNew === trimmedCurrent) return currentText;

    // 1. Check if newText is significantly shorter than currentText (less than 85%)
    if (trimmedNew.length < trimmedCurrent.length * 0.85) {
      // sectional replacement using headers
      const headingRegexes = [
        /【([^】]+)】/g,
        /^#+\s+(.+)$/gm,
        /^\[([^\]]+)\]/gm
      ];
      
      let matchedHeader: string | null = null;
      
      for (const regex of headingRegexes) {
        const matches = [...trimmedNew.matchAll(regex)];
        for (const m of matches) {
          const h = m[0].trim();
          if (trimmedCurrent.includes(h)) {
            matchedHeader = h;
            break;
          }
        }
        if (matchedHeader) break;
      }

      if (matchedHeader) {
        const currentIdx = trimmedCurrent.indexOf(matchedHeader);
        
        let nextCurrentIdx = trimmedCurrent.length;
        const allNextHeaders: number[] = [];
        const headingPatterns = [
          /【[^】]+】/g,
          /^#+\s+.+$/gm,
          /^\[[^\]]+\]/gm
        ];
        
        headingPatterns.forEach(pat => {
          const ms = [...trimmedCurrent.matchAll(pat)];
          ms.forEach(m => {
            const idx = m.index || 0;
            if (idx > currentIdx) {
              allNextHeaders.push(idx);
            }
          });
        });
        
        if (allNextHeaders.length > 0) {
          nextCurrentIdx = Math.min(...allNextHeaders);
        }

        const beforeStr = trimmedCurrent.substring(0, currentIdx);
        const afterStr = trimmedCurrent.substring(nextCurrentIdx);
        return beforeStr + trimmedNew + "\n\n" + afterStr;
      }
      
      // 2. Fallback: single paragraph replacement using similarity (e.g. AI only gave one chunk of text)
      const newParagraphs = trimmedNew.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
      const currentParagraphs = trimmedCurrent.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
      
      if (newParagraphs.length === 1 && currentParagraphs.length > 1) {
        let bestIdx = -1;
        let highestOverlap = -1;
        const newWords = new Set(newParagraphs[0].split(/[、，。：；！？,.\s]+/));
        
        currentParagraphs.forEach((p, idx) => {
          const pWords = p.split(/[、，。：；！？,.\s]+/);
          let overlapCount = 0;
          pWords.forEach(w => {
            if (w && newWords.has(w)) overlapCount++;
          });
          
          const score = overlapCount / Math.max(1, pWords.length + newWords.size - overlapCount);
          if (score > highestOverlap && score > 0.08) {
            highestOverlap = score;
            bestIdx = idx;
          }
        });
        
        if (bestIdx !== -1) {
          const mergedParas = [...currentParagraphs];
          mergedParas[bestIdx] = newParagraphs[0];
          return mergedParas.join('\n\n');
        }
      }

      // 3. Simple change fallback: if it is small, don't throw it away.
      // If it doesn't look like a total delete but rather some appended update/patch, append it.
      if (trimmedNew.length < 350 && !trimmedCurrent.includes(trimmedNew)) {
        return trimmedCurrent + "\n\n--- 智笔局部优化更新 ---\n" + trimmedNew;
      }
    }

    return trimmedNew;
  };

  const updateBook = (
    updates: Partial<Book> & { 
      constitution_patches?: Array<{ search: string, replace: string }>, 
      fullOutline_patches?: Array<{ search: string, replace: string }> 
    },
    mergeLists = false,
    skipHistory = false
  ) => {
    if (!book) return;

    // Save previous state to history
    if (!skipHistory) {
      pushToHistory(book);
    }

    let updatedConstitution = book.constitution;
    if (updates.constitution_patches && Array.isArray(updates.constitution_patches)) {
      updates.constitution_patches.forEach(patch => {
        if (patch.search && updatedConstitution.includes(patch.search)) {
          updatedConstitution = updatedConstitution.replace(patch.search, patch.replace);
        }
      });
    } else if (updates.constitution !== undefined) {
      updatedConstitution = updates.constitution;
    }

    let updatedFullOutline = book.fullOutline;
    if (updates.fullOutline_patches && Array.isArray(updates.fullOutline_patches)) {
      updates.fullOutline_patches.forEach(patch => {
        if (patch.search && updatedFullOutline.includes(patch.search)) {
          updatedFullOutline = updatedFullOutline.replace(patch.search, patch.replace);
        }
      });
    } else if (updates.fullOutline !== undefined) {
      updatedFullOutline = updates.fullOutline;
    }

    // Prepare updates object but strip helper patch keys before applying
    const cleanUpdates = { ...updates };
    delete cleanUpdates.constitution_patches;
    delete cleanUpdates.fullOutline_patches;

    let finalChapters = book.chapters || [];
    let shouldSelectNewChapter = false;
    let newChapterId = '';

    if (cleanUpdates.chapters !== undefined) {
      if (mergeLists && Array.isArray(cleanUpdates.chapters)) {
        let merged = [...finalChapters];
        cleanUpdates.chapters.forEach((updatedCh: any) => {
          const idx = merged.findIndex(ch => ch.id === updatedCh.id || ch.title === updatedCh.title);
          if (idx >= 0) {
            if (updatedCh._delete === true) {
              merged.splice(idx, 1);
            } else {
              merged[idx] = {
                ...merged[idx],
                ...updatedCh
              };
            }
          } else {
            if (updatedCh._delete !== true) {
              const generatedId = updatedCh.id || 'chap_' + Date.now() + Math.random().toString().slice(2, 6);
              merged.push({
                id: generatedId,
                title: updatedCh.title || '新章节',
                outline: updatedCh.outline || '',
                content: updatedCh.content || '',
                order: updatedCh.order !== undefined ? updatedCh.order : (merged.length + 1)
              });
              shouldSelectNewChapter = true;
              newChapterId = generatedId;
            }
          }
        });
        merged.sort((a, b) => (a.order || 0) - (b.order || 0));
        finalChapters = merged.map((ch, idx) => ({ ...ch, order: idx + 1 }));
      } else if (Array.isArray(cleanUpdates.chapters)) {
        finalChapters = cleanUpdates.chapters.map((ch, idx) => ({ ...ch, order: idx + 1 }));
      } else {
        finalChapters = cleanUpdates.chapters;
      }
    }

    const updated = { 
      ...book, 
      ...cleanUpdates,
      chapters: finalChapters,
      constitution: updatedConstitution,
      fullOutline: updatedFullOutline
    };

    setBook(updated);
    try {
      updateBookInStorage(bookId, updated);
    } catch (e) {
      console.warn("Storage update handled safely:", e);
    }

    if (shouldSelectNewChapter && newChapterId) {
      const newIdx = finalChapters.findIndex(c => c.id === newChapterId);
      if (newIdx >= 0) {
        setCurrentChapterIndex(newIdx);
        setActiveTab('body');
      }
    }
  };

  const getTodayWrittenWords = () => {
    return getBookTodayWrittenWords(book);
  };

  // Helper merger function to dynamically merge character, item, subPlot, and settings changes from AI analysis
  const mergeLoreUpdates = (updates: any, currentBook: Book) => {
    if (!updates) return {};
    const newUpdates: Partial<Book> = {};

    if (updates.characters) {
      let currentChars = [...(currentBook.characters || [])];
      updates.characters.forEach((char: any) => {
        const idx = currentChars.findIndex(c => c.id === char.id || c.name === char.name);
        if (idx >= 0) {
          const existing = currentChars[idx];
          currentChars[idx] = { 
            ...existing, 
            ...char, 
            authorStatement: existing ? existing.authorStatement : undefined 
          };
        } else {
          currentChars.push({ id: char.id || 'char_' + Date.now() + Math.random().toString().slice(2, 6), name: char.name, description: char.description });
        }
      });
      newUpdates.characters = currentChars;
    }

    if (updates.items) {
      let currentItems = [...(currentBook.items || [])];
      updates.items.forEach((item: any) => {
        const idx = currentItems.findIndex(i => i.id === item.id || i.name === item.name);
        if (idx >= 0) {
          const existing = currentItems[idx];
          currentItems[idx] = { 
            ...existing, 
            ...item, 
            authorStatement: existing ? existing.authorStatement : undefined 
          };
        } else {
          currentItems.push({ id: item.id || 'item_' + Date.now() + Math.random().toString().slice(2, 6), name: item.name, description: item.description });
        }
      });
      newUpdates.items = currentItems;
    }

    if (updates.settingsCards) {
      let currentSettings = [...(currentBook.settingsCards || [])];
      updates.settingsCards.forEach((setting: any) => {
        const idx = currentSettings.findIndex(s => s.id === setting.id || s.title === setting.title);
        if (idx >= 0) {
          currentSettings[idx] = { ...currentSettings[idx], ...setting };
        } else {
          currentSettings.push({ id: setting.id || 'set_' + Date.now() + Math.random().toString().slice(2, 6), title: setting.title, description: setting.description });
        }
      });
      newUpdates.settingsCards = currentSettings;
    }

    if (updates.mainPlot !== undefined) {
      newUpdates.mainPlot = updates.mainPlot;
    }

    if (updates.fullOutline !== undefined) {
      newUpdates.fullOutline = updates.fullOutline;
    }

    if (updates.fullOutline_patches !== undefined) {
      newUpdates.fullOutline_patches = updates.fullOutline_patches;
    }

    if (updates.subPlots) {
      let currentSubs = [...(currentBook.subPlots || [])];
      updates.subPlots.forEach((sub: any) => {
        const idx = currentSubs.findIndex(s => s.id === sub.id || s.title === sub.title);
        if (idx >= 0) {
          currentSubs[idx] = { ...currentSubs[idx], ...sub };
        } else {
          currentSubs.push({ id: sub.id || 'sub_' + Date.now() + Math.random().toString().slice(2, 6), title: sub.title, description: sub.description });
        }
      });
      newUpdates.subPlots = currentSubs;
    }

    if (updates.writingRules) {
      let currentRules = [...(currentBook.writingRules || [])];
      updates.writingRules.forEach((rule: any) => {
        const idx = currentRules.findIndex(r => r.id === rule.id || r.rule === rule.rule);
        if (idx >= 0) {
          if (currentRules[idx].locked) {
            // Keep completely as-is, ignore any modification or deletion from AI
            return;
          }
          if (rule._delete) {
            currentRules.splice(idx, 1);
          } else {
            currentRules[idx] = { ...currentRules[idx], ...rule };
          }
        } else if (!rule._delete) {
          currentRules.push({
            id: rule.id || 'rule_' + Date.now() + Math.random().toString().slice(2, 6),
            type: rule.type || 'body',
            startChapter: rule.startChapter || 1,
            endChapter: rule.endChapter || 10,
            rule: rule.rule,
            isUniversal: !!rule.isUniversal,
            locked: !!rule.locked
          });
        }
      });
      newUpdates.writingRules = currentRules;
    }

    if (updates.volumes) {
      let currentVolumes = [...(currentBook.volumes || [])];
      updates.volumes.forEach((vol: any) => {
        const idx = currentVolumes.findIndex(v => v.id === vol.id || v.title === vol.title || (v.order !== undefined && v.order === vol.order));
        if (idx >= 0) {
          if (vol._delete) {
            currentVolumes.splice(idx, 1);
          } else {
            currentVolumes[idx] = { ...currentVolumes[idx], ...vol };
          }
        } else if (!vol._delete) {
          currentVolumes.push({
            id: vol.id || 'vol_' + Date.now() + Math.random().toString().slice(2, 6),
            order: vol.order || (currentVolumes.length + 1),
            title: vol.title || `第${currentVolumes.length + 1}卷`,
            outline: vol.outline || ''
          });
        }
      });
      newUpdates.volumes = currentVolumes;
    }

    if (updates.segments || updates.volumeSegments) {
      const incomingSegments = updates.segments || updates.volumeSegments;
      let currentSegments = [...(currentBook.volumeSegments || currentBook.segments || [])];
      incomingSegments.forEach((seg: any) => {
        const idx = currentSegments.findIndex(s => s.id === seg.id || s.title === seg.title || (s.order !== undefined && s.order === seg.order));
        if (idx >= 0) {
          if (seg._delete) {
            currentSegments.splice(idx, 1);
          } else {
            currentSegments[idx] = { ...currentSegments[idx], ...seg };
          }
        } else if (!seg._delete) {
          currentSegments.push({
            id: seg.id || 'seg_' + Date.now() + Math.random().toString().slice(2, 6),
            order: seg.order || (currentSegments.length + 1),
            title: seg.title || `第${currentSegments.length + 1}段`,
            outline: seg.outline || ''
          });
        }
      });
      newUpdates.volumeSegments = currentSegments;
      newUpdates.segments = currentSegments;
    }

    if (updates.styleAnchor !== undefined) {
      newUpdates.styleAnchor = updates.styleAnchor;
    } else if (updates.style !== undefined) {
      newUpdates.styleAnchor = updates.style;
    }

    if (updates.constitutionAuthorStatement !== undefined) {
      newUpdates.constitutionAuthorStatement = updates.constitutionAuthorStatement;
    }

    return newUpdates;
  };

  const generateChapter = async () => {
    if (!book || isGenerating) return;
    const currentChapter = book.chapters[currentChapterIndex];
    if (!currentChapter.outline) {
      alert('请先设定本章大纲');
      return;
    }

    // Save previous state to history
    pushToHistory(book);

    setIsGenerating(true);
    setGenerationStep('pre');
    
    // We will slowly accumulate updates of the book in a copy to feed into successive steps
    let currentBookState = { ...book };

    try {
      // ----------------------------------------------------
      // PHASE 1: Pre-generation lore alignment and updates
      // ----------------------------------------------------
      console.log("Starting Phase 1: Pre-generate lore prep");
      const preResponse = await fetch('/api/ai/pre-generate-lore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          constitution: currentBookState.constitution,
          chapterTitle: currentChapter.title,
          chapterOutline: currentChapter.outline,
          modelConfig: activeModel,
          currentLoreScope: {
            constitution: currentBookState.constitution,
            constitutionAuthorStatement: currentBookState.constitutionAuthorStatement,
            fullOutlineAuthorStatement: currentBookState.fullOutlineAuthorStatement,
            characters: currentBookState.characters || [],
            items: currentBookState.items || [],
            settingsCards: currentBookState.settingsCards || [],
            mainPlot: currentBookState.mainPlot || '',
            subPlots: currentBookState.subPlots || []
          }
        })
      });

      let preUpdates = {};
      if (preResponse.ok) {
        const preData = await preResponse.json();
        deductQuota(2500);
        if (preData.updates) {
          preUpdates = preData.updates;
          console.log("Phase 1 preUpdates received:", preUpdates);
          // Apply them immediately to local state so the UI reflects the changes
          const mergedLorePre = mergeLoreUpdates(preUpdates, currentBookState);
          currentBookState = {
            ...currentBookState,
            ...mergedLorePre
          };
          setBook(currentBookState);
          // Persist these intermediate pre-updates to persistent storage
          try {
            updateBookInStorage(bookId, currentBookState);
          } catch (e) {
            console.warn("Storage update in Phase 1 handled safely:", e);
          }
        }
      } else {
        console.warn(`Phase 1 Pre-generation lore failed: ${preResponse.status}`);
      }

      // ----------------------------------------------------
      // PHASE 2: Chapter body generation
      // ----------------------------------------------------
      setGenerationStep('body');
      console.log("Starting Phase 2: Generating main chapter body text with updated state");
      
      // Filter writing rules active for this specific chapter
      const matchingWritingRules = (currentBookState.writingRules || [])
        .filter(r => r.type === 'body' && (r.isUniversal || ((currentChapterIndex + 1) >= r.startChapter && (currentChapterIndex + 1) <= r.endChapter)))
        .map(r => r.rule);

      // Extract previous chapter details for continuous narration
      let prevChapterLast800 = '';
      let prevChapterLastParagraph = '';
      if (currentChapterIndex > 0) {
        const prevChapter = currentBookState.chapters[currentChapterIndex - 1];
        if (prevChapter && prevChapter.content) {
          const content = prevChapter.content.trim();
          prevChapterLast800 = content.length > 800 ? content.slice(-800) : content;
          
          const paragraphs = content.split('\n').map(p => p.trim()).filter(Boolean);
          prevChapterLastParagraph = paragraphs.length > 0 ? paragraphs[paragraphs.length - 1] : '';
        }
      }

      const bodyResponse = await fetch('/api/ai/generate-chapter-v2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          constitution: currentBookState.constitution,
          chapterTitle: currentChapter.title,
          chapterOutline: currentChapter.outline,
          customPrompt: currentBookState.basePrompt,
          writingRules: matchingWritingRules,
          prevChapterLast805: prevChapterLast800, // wait let's use the exact original params keys
          prevChapterLast800,
          prevChapterLastParagraph,
          modelConfig: activeModel,
          currentLoreScope: {
            constitution: currentBookState.constitution,
            constitutionAuthorStatement: currentBookState.constitutionAuthorStatement,
            fullOutlineAuthorStatement: currentBookState.fullOutlineAuthorStatement,
            characters: currentBookState.characters || [],
            items: currentBookState.items || [],
            settingsCards: currentBookState.settingsCards || [],
            mainPlot: currentBookState.mainPlot || '',
            subPlots: currentBookState.subPlots || []
          }
        })
      });

      if (!bodyResponse.ok) {
        let errorMsg = `正文生成失败 (${bodyResponse.status})`;
        try {
          const bErrorData = await bodyResponse.json();
          if (bErrorData.error) errorMsg = bErrorData.error;
        } catch (e) {}
        throw new Error(errorMsg);
      }

      const bodyData = await bodyResponse.json();
      deductQuota(8000);
      const generatedContentText = bodyData.text || '';

      // ----------------------------------------------------
      // PHASE 3: Post-generation evaluation and lore update
      // ----------------------------------------------------
      setGenerationStep('post');
      console.log("Starting Phase 3: Post-generate evaluation & metrics analytics");

      const postResponse = await fetch('/api/ai/post-generate-lore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          generatedText: generatedContentText,
          constitution: currentBookState.constitution,
          modelConfig: activeModel,
          currentLoreScope: {
            constitution: currentBookState.constitution,
            constitutionAuthorStatement: currentBookState.constitutionAuthorStatement,
            fullOutlineAuthorStatement: currentBookState.fullOutlineAuthorStatement,
            characters: currentBookState.characters || [],
            items: currentBookState.items || [],
            settingsCards: currentBookState.settingsCards || [],
            mainPlot: currentBookState.mainPlot || '',
            subPlots: currentBookState.subPlots || []
          }
        })
      });

      let postUpdates = {};
      let finalMetrics = DEFAULT_METRICS;

      if (postResponse.ok) {
        const postData = await postResponse.json();
        deductQuota(3500);
        postUpdates = postData.updates || {};
        finalMetrics = postData.metrics || DEFAULT_METRICS;
        console.log("Phase 3 postUpdates and metrics:", postUpdates, finalMetrics);
      } else {
        console.warn(`Phase 3 Post-generation lore failed: ${postResponse.status}`);
      }

      // Compile everything together and save into final book context
      const updatedChapters = [...currentBookState.chapters];
      updatedChapters[currentChapterIndex] = {
        ...currentChapter,
        content: generatedContentText,
        metrics: finalMetrics
      };

      const mergedLorePost = mergeLoreUpdates(postUpdates, { ...currentBookState, chapters: updatedChapters });
      
      const finalBookState = {
        ...currentBookState,
        chapters: updatedChapters,
        ...mergedLorePost
      };

      setBook(finalBookState);

      // Persist final aggregated state to storage
      try {
        updateBookInStorage(bookId, finalBookState);
      } catch (e) {
        console.warn("Final storage update handled safely:", e);
      }

    } catch (err: any) {
      console.error("Modular 3-step compilation failed:", err);
      alert(err.message || '网络请求失败，请检查连接。');
    } finally {
      setIsGenerating(false);
      setGenerationStep('idle');
    }
  };

  // 记录刚刚点击复制的大纲卡片 ID（用于呈现2秒的已复制勾选反馈）
  const [copiedOutlineCardId, setCopiedOutlineCardId] = useState<string | null>(null);

  // 一次性自动合并复制章节标题 + 章节内容到剪贴板
  const handleCopyOutlineCard = (id: string, title: string, outline: string) => {
    const titlePart = (title || '').trim();
    const outlinePart = (outline || '').trim();
    // 一次性合并复制，而非先后复制两次
    const combinedText = outlinePart ? `${titlePart}\n\n${outlinePart}` : titlePart;

    const onDone = () => {
      setCopiedOutlineCardId(id);
      setTimeout(() => {
        setCopiedOutlineCardId(prev => (prev === id ? null : prev));
      }, 2000);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(combinedText).then(() => {
        onDone();
      }).catch(() => {
        try {
          const textArea = document.createElement("textarea");
          textArea.value = combinedText;
          textArea.style.position = "fixed";
          textArea.style.left = "-999999px";
          textArea.style.top = "-999999px";
          document.body.appendChild(textArea);
          textArea.focus();
          textArea.select();
          document.execCommand('copy');
          document.body.removeChild(textArea);
          onDone();
        } catch (e) {
          console.error("Copy failed", e);
        }
      });
    } else {
      try {
        const textArea = document.createElement("textarea");
        textArea.value = combinedText;
        textArea.style.position = "fixed";
        textArea.style.left = "-999999px";
        textArea.style.top = "-999999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
        onDone();
      } catch (e) {
        console.error("Copy failed", e);
      }
    }
  };

  // 一次性自动合并复制章纲（章节标题 + 合并章纲内容，若同时存在大白话和结构化版本，就都复制并各自标注版本）
  const handleCopyChapterOutline = (chapter: Chapter) => {
    const titlePart = (chapter.title || '').trim();
    const plainOutline = getChapterPlainOutline(chapter).trim();
    const structuredOutline = getChapterStructuredOutline(chapter).trim();
    const hasPlain = plainOutline.length > 0;
    const hasStructured = structuredOutline.length > 0;

    let outlineContent = '';
    if (hasPlain && hasStructured) {
      outlineContent = `大白话：\n${plainOutline}\n\n结构化版本：\n${structuredOutline}`;
    } else if (hasPlain) {
      outlineContent = plainOutline;
    } else if (hasStructured) {
      outlineContent = structuredOutline;
    } else {
      outlineContent = (chapter.outline || '').trim();
    }

    const combinedText = outlineContent ? `${titlePart}\n\n${outlineContent}` : titlePart;

    const onDone = () => {
      setCopiedOutlineCardId(chapter.id);
      setTimeout(() => {
        setCopiedOutlineCardId(prev => (prev === chapter.id ? null : prev));
      }, 2000);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(combinedText).then(() => {
        onDone();
      }).catch(() => {
        try {
          const textArea = document.createElement("textarea");
          textArea.value = combinedText;
          textArea.style.position = "fixed";
          textArea.style.left = "-999999px";
          textArea.style.top = "-999999px";
          document.body.appendChild(textArea);
          textArea.focus();
          textArea.select();
          document.execCommand('copy');
          document.body.removeChild(textArea);
          onDone();
        } catch (e) {
          console.error("Copy failed", e);
        }
      });
    } else {
      try {
        const textArea = document.createElement("textarea");
        textArea.value = combinedText;
        textArea.style.position = "fixed";
        textArea.style.left = "-999999px";
        textArea.style.top = "-999999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
        onDone();
      } catch (e) {
        console.error("Copy fallback failed", e);
      }
    }
  };

  const handleCopyContent = () => {
    if (!book) return;
    const currentChapter = book.chapters[currentChapterIndex];
    if (!currentChapter) {
      alert("无可复制章节！");
      return;
    }
    const titleText = currentChapter.title || "";
    const bodyText = currentChapter.content || "";
    
    const combinedText = `${titleText}\n\n${bodyText}`;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(combinedText).then(() => {
        alert("✅ 章节标题与正文内容复制成功！已为您放入剪贴板。");
      }).catch(err => {
        fallbackCopyText(combinedText);
      });
    } else {
      fallbackCopyText(combinedText);
    }
  };

  const fallbackCopyText = (text: string) => {
    try {
      const textArea = document.createElement("textarea");
      textArea.value = text;
      textArea.style.position = "fixed";
      textArea.style.left = "-999999px";
      textArea.style.top = "-999999px";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      alert("✅ 章节标题与正文内容复制成功！已为您放入剪贴板。");
    } catch (err) {
      console.error(err);
      alert("❌ 复制失败，您的浏览器不支持或禁用了剪贴板写入权限。");
    }
  };

  const isLoreFullyPopulated = (b: Book) => {
    const hasSettings = b.settingsCards && b.settingsCards.length > 0;
    const hasCharacters = b.characters && b.characters.length > 0;
    const hasItems = b.items && b.items.length > 0;
    const hasWritingRules = b.writingRules && b.writingRules.length > 0 &&
      b.writingRules.some(r => r.type === 'outline') &&
      b.writingRules.some(r => r.type === 'body');
    const hasMainPlot = b.mainPlot && b.mainPlot.trim().length > 5;
    const hasSubPlots = b.subPlots && b.subPlots.length > 0;

    return !!(hasSettings && hasCharacters && hasItems && hasWritingRules && hasMainPlot && hasSubPlots);
  };

  const handleContinuePreset = async () => {
    if (!book || isContinuingPreset) return;
    
    // Take a snapshot of the current book before any AI continuation steps modification
    setBookSnapshotBeforeXuxie(JSON.parse(JSON.stringify(book)));
    
    setIsContinuingPreset(true);
    setIsOptimizing(true);
    
    try {
      let activeBookState = { ...book };
      const loaded = isLoreFullyPopulated(activeBookState);

      if (!loaded) {
        setOptimizingMessage('【第一阶段：补充打底世界观设定】大模型检测到该书设定卡片、人设、登场宝物、前后文规则或主/支情节还不完善，正在为您深度整理出全景设定和主支剧情储备...');
        
        const response = await fetch('/api/ai/continue-preset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullOutline: activeBookState.fullOutline,
            chapters: activeBookState.chapters,
            lastSyncedChapter: activeBookState.lastSyncedChapter || 0,
            currentLoreScope: {
              constitution: activeBookState.constitution,
              constitutionAuthorStatement: activeBookState.constitutionAuthorStatement,
              fullOutlineAuthorStatement: activeBookState.fullOutlineAuthorStatement,
              characters: activeBookState.characters || [],
              items: activeBookState.items || [],
              settingsCards: activeBookState.settingsCards || [],
              writingRules: activeBookState.writingRules || [],
              mainPlot: activeBookState.mainPlot || '',
              subPlots: activeBookState.subPlots || []
            },
            modelConfig: activeModel
          })
        });

        if (!response.ok) {
          throw new Error(`第一阶段设定补齐失败 (${response.status})`);
        }

        const updates = await response.json();
        const mergedLore = mergeLoreUpdates(updates, activeBookState);
        let finalBookState = { ...activeBookState, ...mergedLore };
        
        if (updates.mainPlot) {
          finalBookState.mainPlot = updates.mainPlot;
        }
        if (updates.subPlots) {
          finalBookState.subPlots = updates.subPlots;
        }

        if (updates.writingRules) {
          let currentRules = [...(activeBookState.writingRules || [])];
          updates.writingRules.forEach((rule: any) => {
            const idx = currentRules.findIndex(r => r.id === rule.id || r.rule === rule.rule);
            if (idx >= 0) {
              if (currentRules[idx].locked) {
                // Keep completely as-is, ignore any modification or deletion from AI
                return;
              }
              if (rule._delete) {
                currentRules.splice(idx, 1);
              } else {
                currentRules[idx] = { ...currentRules[idx], ...rule };
              }
            } else if (!rule._delete) {
              currentRules.push({
                id: rule.id || 'rule_' + Date.now() + Math.random().toString().slice(2, 6),
                type: rule.type,
                startChapter: rule.startChapter || 1,
                endChapter: rule.endChapter || 100,
                rule: rule.rule,
                isUniversal: rule.isUniversal !== undefined ? rule.isUniversal : true,
                locked: !!rule.locked
              });
            }
          });
          finalBookState.writingRules = currentRules;
        }

        activeBookState = finalBookState;
        updateBook(finalBookState);
      }

      // Phase 2: Generate dynamic chapter content with AI self-check loop
      setOptimizingMessage('【第二阶段：智能撰写新章节并启动反向自检】设定背景与主支线已齐全！AI 正在撰写最新章节大纲与完整正文，并参照已有设定与前文展开 2 轮防割裂质检验证，自我优化写作规则链...');
      
      const draftResponse = await fetch('/api/ai/xu-xie-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          book: activeBookState,
          userSuggestion: '',
          modelConfig: activeModel
        })
      });

      if (!draftResponse.ok) {
        throw new Error(`续写第二阶段生成失败 (${draftResponse.status})`);
      }

      const draftResult = await draftResponse.json();
      
      const mergedLore = mergeLoreUpdates(draftResult.loreUpdates || {}, activeBookState);
      const initialEvolvedBook = {
        ...activeBookState,
        ...mergedLore
      };

      // Load into review state to display scrollable popup
      setReviewChapter({
        title: draftResult.title,
        outline: draftResult.outline,
        content: draftResult.content,
        targetChapterOrder: draftResult.targetChapterOrder,
        isEditingLatestEmpty: draftResult.isEditingLatestEmpty,
        thoughtsLog: draftResult.thoughtsLog,
        selfCheckPassed: draftResult.selfCheckPassed,
        selfCheckReason: draftResult.selfCheckReason,
        optimizedRules: draftResult.optimizedRules,
        evolvedBook: initialEvolvedBook
      });
      setUserSuggestion(''); // Clear feedback
      setShowReviewPanel(true); // Open floating panel

    } catch (error: any) {
      console.error('Failed to run smart xuxie preset:', error);
      alert(`❌ 续写错误: ${error.message || error}`);
    } finally {
      setIsContinuingPreset(false);
      setIsOptimizing(false);
    }
  };

  const handleReviewApprove = () => {
    if (!book || !reviewChapter) return;
    
    // Use the accumulated evolvedBook that includes all iterated modifications to date
    const baseBook = reviewChapter.evolvedBook || book;
    
    let updatedChapters = [...(baseBook.chapters || [])];
    let newChapterIndex = currentChapterIndex;

    const DEFAULT_METRIES = {
      visual: 85,
      empathy: 85,
      immersion: 85,
      satisfaction: 85,
      flow: 85,
      interest: 85,
      logic: 85,
      aiRate: 15
    };

    if (reviewChapter.isEditingLatestEmpty && updatedChapters.length > 0) {
      // Overwrite content & outline of empty latest chapter
      const lastIndex = updatedChapters.length - 1;
      updatedChapters[lastIndex] = {
        ...updatedChapters[lastIndex],
        title: reviewChapter.title,
        outline: reviewChapter.outline,
        content: reviewChapter.content,
        metrics: DEFAULT_METRIES
      };
      newChapterIndex = lastIndex;
    } else {
      // Append new chapter to book.chapters
      const nextOrder = reviewChapter.targetChapterOrder;
      const newCh = {
        id: 'ch_' + Date.now() + Math.random().toString().slice(2, 6),
        order: nextOrder,
        title: reviewChapter.title,
        outline: reviewChapter.outline,
        content: reviewChapter.content,
        metrics: DEFAULT_METRIES
      };
      updatedChapters.push(newCh);
      newChapterIndex = updatedChapters.length - 1;
    }

    // Merge optimizedRules if returned
    let updatedRules = [...(baseBook.writingRules || [])];
    if (reviewChapter.optimizedRules) {
      const { outlineRules, bodyRules } = reviewChapter.optimizedRules;
      if (outlineRules) {
        // Find if there is a universal outline rule
        const idx = updatedRules.findIndex(r => r.type === 'outline' && r.isUniversal);
        if (idx >= 0) {
          if (!updatedRules[idx].locked) {
            updatedRules[idx] = { ...updatedRules[idx], rule: outlineRules };
          }
        } else {
          updatedRules.push({
            id: 'rule_outline_' + Date.now(),
            type: 'outline',
            startChapter: 1,
            endChapter: 100,
            rule: outlineRules,
            isUniversal: true
          });
        }
      }
      if (bodyRules) {
        const idx = updatedRules.findIndex(r => r.type === 'body' && r.isUniversal);
        if (idx >= 0) {
          if (!updatedRules[idx].locked) {
            updatedRules[idx] = { ...updatedRules[idx], rule: bodyRules };
          }
        } else {
          updatedRules.push({
            id: 'rule_body_' + Date.now(),
            type: 'body',
            startChapter: 1,
            endChapter: 100,
            rule: bodyRules,
            isUniversal: true
          });
        }
      }
    }

    updateBook({
      ...baseBook,
      chapters: updatedChapters,
      writingRules: updatedRules
    });

    setCurrentChapterIndex(newChapterIndex);
    setActiveTab('body'); // automatically view the newly added body!
    setShowReviewPanel(false);
    setReviewChapter(null);
    setBookSnapshotBeforeXuxie(null);

    alert(`✨ 章节《${reviewChapter.title}》已完美采纳落盘！大纲和正文均已成功存入。\n此外，在此次续写期间迭代优化过的设定卡片、人物列表、物品宝物及主支剧情线、写作规则也已同步存入大世界观（本设）中！`);
  };

  const handleReviewCancel = () => {
    setShowCancelConfirmModal(true);
  };

  const handleReviewCancelConfirm = () => {
    if (bookSnapshotBeforeXuxie) {
      setBook(bookSnapshotBeforeXuxie);
      try {
        updateBookInStorage(bookId, bookSnapshotBeforeXuxie);
      } catch (e) {
        console.warn("Revert storage update handled safely:", e);
      }
      setBookSnapshotBeforeXuxie(null);
    }
    setShowReviewPanel(false);
    setReviewChapter(null);
    setShowCancelConfirmModal(false);
  };

  const handleReviewReject = async () => {
    if (!book || !reviewChapter || isReviewSubmitting) return;
    if (!userSuggestion.trim()) {
      alert("请输入您的修改建议，以便大模型具有针对性地优化大纲和写作规则！");
      return;
    }

    setIsReviewSubmitting(true);
    try {
      // CRITICAL: We pass the CURRENT accumulated evolvedBook base state (containing all previously successful edits) instead of original book state!
      const currentEvolvedBook = reviewChapter.evolvedBook || book;

      const response = await fetch('/api/ai/xu-xie-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          book: currentEvolvedBook,
          userSuggestion: userSuggestion,
          modelConfig: activeModel,
          existingDraft: {
            title: reviewChapter.title,
            outline: reviewChapter.outline,
            content: reviewChapter.content
          }
        })
      });

      if (!response.ok) {
        throw new Error(`重构失败 (${response.status})`);
      }

      const draftResult = await response.json();
      
      // Merge all newly extracted and modified lore parameters into the evolvedBook
      const mergedLore = mergeLoreUpdates(draftResult.loreUpdates || {}, currentEvolvedBook);
      const nextEvolvedBook = {
        ...currentEvolvedBook,
        ...mergedLore
      };

      setReviewChapter({
        title: draftResult.title,
        outline: draftResult.outline,
        content: draftResult.content,
        targetChapterOrder: draftResult.targetChapterOrder,
        isEditingLatestEmpty: draftResult.isEditingLatestEmpty,
        thoughtsLog: draftResult.thoughtsLog,
        selfCheckPassed: draftResult.selfCheckPassed,
        selfCheckReason: draftResult.selfCheckReason,
        optimizedRules: draftResult.optimizedRules,
        evolvedBook: nextEvolvedBook
      });
      
      setUserSuggestion(''); // clear text box after success
      alert("✨ 已经根据您的修改意图进行了深层重构。不仅更新了正文和大纲，并且对修改后的人物、世界观、修行功法及剧情等进行了关联性的本设沉淀！您可以继续给出反馈进行无限迭代。");
    } catch (e: any) {
      console.error(e);
      alert(`❌ 重写生成失败: ${e.message || e}`);
    } finally {
      setIsReviewSubmitting(false);
    }
  };

  const handleEditFullOutline = async (action: 'optimize' | 'expand' | 'sync') => {
    if (!book || isOutlineAiLoading) return;
    setIsOutlineAiLoading(true);
    try {
      const res = await fetch('/api/ai/edit-full-outline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          fullOutline: book.fullOutline,
          fullOutlineAuthorStatement: book.fullOutlineAuthorStatement,
          constitution: book.constitution,
          chapters: book.chapters,
          modelConfig: activeModel,
          customPrompt: outlineAiInstruction
        })
      });

      if (!res.ok) {
        throw new Error(`AI 大纲处理失败 (${res.status})`);
      }

      const data = await res.json();
      if (data && data.updatedOutline) {
        updateBook({ fullOutline: data.updatedOutline });
        setOutlineAiInstruction('');
        alert("✨ AI 大纲助理已成功对您的全书大纲进行了演进修改与落盘更新！");
      } else {
        throw new Error("模型未返回合法的生成结果。");
      }
    } catch (e: any) {
      console.error(e);
      alert(`❌ AI大纲助力出错: ${e.message || e}`);
    } finally {
      setIsOutlineAiLoading(false);
    }
  };

  const refineChapterContent = async () => {
    if (!book || isOptimizing) return;
    const currentChapter = book.chapters[currentChapterIndex];
    if (!currentChapter || !currentChapter.content) {
      alert('本章尚无正文，无法进行精修。请先输入或生成正文。');
      return;
    }

    pushToHistory(book);

    setOptimizingMessage('AI大模型正在根据当前的「五感、两性、AI率、字数是否在2200~2500字黄金区间内」这9大维度数据，全方位至臻精修本章正文，请稍候...');
    setIsOptimizing(true);

    try {
      const metrics = currentChapter.metrics || DEFAULT_METRICS;
      const wordCount = currentChapter.content.length;
      const isWordCountInTarget = wordCount >= 2200 && wordCount <= 2500;

      const response = await fetch('/api/ai/refine-chapter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          constitution: book.constitution,
          content: currentChapter.content,
          modelConfig: activeModel,
          metrics,
          wordCount,
          isWordCountInTarget,
          customPrompt: refinePrompt,
          currentLoreScope: {
            constitution: book.constitution,
            constitutionAuthorStatement: book.constitutionAuthorStatement,
            fullOutlineAuthorStatement: book.fullOutlineAuthorStatement,
            characters: book.characters || [],
            items: book.items || [],
            settingsCards: book.settingsCards || [],
            mainPlot: book.mainPlot || '',
            subPlots: book.subPlots || []
          }
        })
      });

      if (!response.ok) {
        let errorMsg = `精修失败 (${response.status})`;
        try {
          const errorData = await response.json();
          if (errorData.error) errorMsg = errorData.error;
        } catch (e) {}
        throw new Error(errorMsg);
      }

      const data = await response.json();
      deductQuota(4500);

      const updatedChapters = [...book.chapters];
      updatedChapters[currentChapterIndex] = {
        ...currentChapter,
        content: data.optimizedText,
        metrics: data.metrics || DEFAULT_METRICS
      };

      const mergedLore = mergeLoreUpdates(data.updates, book);

      updateBook({
        chapters: updatedChapters,
        ...mergedLore
      });

      alert(`✅ 全方位智能精修重构已完成！本章已基于九维度病例针对性升格。最新字数：${data.optimizedText.length} 字。`);
    } catch (err: any) {
      console.error(err);
      alert(err.message || '网络请求失败，请联系管理员。');
    } finally {
      setIsOptimizing(false);
    }
  };

  const resizeChapterContent = async () => {
    if (!book || isOptimizing) return;
    const currentChapter = book.chapters[currentChapterIndex];
    if (!currentChapter || !currentChapter.content) {
      alert('本章尚无正文，无法进行扩/缩写。请先输入或生成正文。');
      return;
    }

    const currentLen = currentChapter.content.length;
    if (currentLen >= 2200 && currentLen <= 2500) {
      alert(`当前章节字数为 ${currentLen} 字，已在 2200～2500 字合适区间内，无需改写。`);
      return;
    }

    const isTooShort = currentLen < 2200;
    const selectedPrompt = isTooShort ? resizeExpandPrompt : resizeShrinkPrompt;
    const actionName = isTooShort ? '一键扩写' : '一键缩写';

    // Save previous state to history
    pushToHistory(book);

    setOptimizingMessage(`AI大模型正在对本章正文进行${actionName}（目前为 ${currentLen} 字，正在改写调整至 2200～2500 字），请稍候...`);
    setIsOptimizing(true);

    try {
      const response = await fetch('/api/ai/resize-chapter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          constitution: book.constitution,
          content: currentChapter.content,
          modelConfig: activeModel,
          customPrompt: selectedPrompt,
          currentLoreScope: {
            constitution: book.constitution,
            constitutionAuthorStatement: book.constitutionAuthorStatement,
            fullOutlineAuthorStatement: book.fullOutlineAuthorStatement,
            characters: book.characters || [],
            items: book.items || [],
            settingsCards: book.settingsCards || [],
            mainPlot: book.mainPlot || '',
            subPlots: book.subPlots || []
          }
        })
       });

      if (!response.ok) {
        let errorMsg = `${actionName}失败 (${response.status})`;
        try {
          const errorData = await response.json();
          if (errorData.error) errorMsg = errorData.error;
        } catch (e) {}
        throw new Error(errorMsg);
      }

      const data = await response.json();
      deductQuota(4000);

      const updatedChapters = [...book.chapters];
      updatedChapters[currentChapterIndex] = {
        ...currentChapter,
        content: data.optimizedText,
        metrics: data.metrics || DEFAULT_METRICS
      };

      // Merge lore developments optionally updated during optimization
      const mergedLore = mergeLoreUpdates(data.updates, book);

      updateBook({
        chapters: updatedChapters,
        ...mergedLore
      });

      alert(`${actionName}重构已完成！正文字数已成功自 ${currentLen} 字调整至：${data.optimizedText.length} 字（处于 2200～2500 黄金区间内）。`);
    } catch (err: any) {
      console.error(err);
      alert(err.message || '网络请求失败，请联系管理员。');
    } finally {
      setIsOptimizing(false);
    }
  };

  const optimizeForMetric = async (metricKey: string) => {
    if (!book || isOptimizing) return;
    const currentChapter = book.chapters[currentChapterIndex];
    if (!currentChapter || !currentChapter.content) {
      alert('本章尚无正文，无法进行优化。请先输入或生成正文。');
      return;
    }

    // Save previous state to history
    pushToHistory(book);

    setOptimizingMessage('AI大模型正在进行指标专项润色与重写，请稍候...');
    setIsOptimizing(true);
    try {
      const response = await fetch('/api/ai/optimize-chapter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          constitution: book.constitution,
          content: currentChapter.content,
          targetMetric: metricKey,
          modelConfig: activeModel,
          currentLoreScope: {
            constitution: book.constitution,
            constitutionAuthorStatement: book.constitutionAuthorStatement,
            fullOutlineAuthorStatement: book.fullOutlineAuthorStatement,
            characters: book.characters || [],
            items: book.items || [],
            settingsCards: book.settingsCards || [],
            mainPlot: book.mainPlot || '',
            subPlots: book.subPlots || []
          }
        })
      });

      if (!response.ok) {
        let errorMsg = `优化润色失败 (${response.status})`;
        try {
          const errorData = await response.json();
          if (errorData.error) errorMsg = errorData.error;
        } catch (e) {}
        throw new Error(errorMsg);
      }

      const data = await response.json();
      deductQuota(4000);
      
      const updatedChapters = [...book.chapters];
      updatedChapters[currentChapterIndex] = {
        ...currentChapter,
        content: data.optimizedText,
        metrics: data.metrics || DEFAULT_METRICS
      };

      // Merge lore developments optionally updated during optimization
      const mergedLore = mergeLoreUpdates(data.updates, book);

      updateBook({
        chapters: updatedChapters,
        ...mergedLore
      });

      const keyNames: Record<string, string> = {
        visual: '画面感', empathy: '代入感', immersion: '沉浸感', satisfaction: '爽感',
        flow: '流畅感', interest: '趣味性', logic: '逻辑性', aiRate: '去AI率'
      };
      alert(`针对「${keyNames[metricKey] || metricKey}」的AI专项润色重写已完成！相关人设剧情设定也已同步演进。`);
    } catch (err: any) {
      console.error(err);
      alert(err.message || '网络请求失败，请联系管理员。');
    } finally {
      setIsOptimizing(false);
    }
  };

  // --- 导出选择与处理逻辑 ---
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isZipExportModalOpen, setIsZipExportModalOpen] = useState(false);
  const [isGeneratingZip, setIsGeneratingZip] = useState(false);
  const [zipProgressStatus, setZipProgressStatus] = useState<string>('');

  // 1. 导出全书 (包含设定、全部大纲、正文及导入校验数据)
  const handleExportFullBook = () => {
    if (!book) return;
    let fullText = `============================================================\n`;
    fullText += `《${book.title}》 完整小说企划及正文导出\n`;
    fullText += `导出时间：${new Date().toLocaleString()}\n`;
    fullText += `============================================================\n\n`;

    // 1. 宪章（核心宪章，前文摘要，设定，人设，物品，剧情主支，撰写规则，风格描点，读者画像）
    fullText += `┌──────────────────────────────────────────┐\n`;
    fullText += `│                一、 宪 章 与 设 定        │\n`;
    fullText += `└──────────────────────────────────────────┘\n\n`;

    // 1.1 核心宪章
    fullText += `【1.1 核心宪章】\n`;
    fullText += `${book.constitution || '暂无核心宪章'}\n`;
    if (book.constitutionAuthorStatement) {
      fullText += `  * 作者声明：${book.constitutionAuthorStatement}\n`;
    }
    fullText += `\n`;

    // 1.2 前文摘要
    fullText += `【1.2 前文摘要】\n`;
    fullText += `${book.previousStorySummary || '暂无前文摘要'}\n\n`;

    // 1.3 设定
    fullText += `【1.3 设定卡片】\n`;
    if (book.settingsCards && book.settingsCards.length > 0) {
      book.settingsCards.forEach((card, idx) => {
        fullText += `  设定 ${idx + 1}：${card.title}\n`;
        fullText += `  描述：${card.description}\n\n`;
      });
    } else {
      fullText += `  暂无设定卡片\n\n`;
    }

    // 1.4 人设
    fullText += `【1.4 角色人设】\n`;
    if (book.characters && book.characters.length > 0) {
      book.characters.forEach((char, idx) => {
        fullText += `  角色 ${idx + 1}：${char.name}\n`;
        fullText += `  简介：${char.description}\n`;
        if (char.authorStatement) {
          fullText += `  作者声明：${char.authorStatement}\n`;
        }
        fullText += `\n`;
      });
    } else {
      fullText += `  暂无角色人设\n\n`;
    }

    // 1.5 物品
    fullText += `【1.5 物品道具】\n`;
    if (book.items && book.items.length > 0) {
      book.items.forEach((item, idx) => {
        fullText += `  物品 ${idx + 1}：${item.name}\n`;
        fullText += `  描述：${item.description}\n`;
        if (item.authorStatement) {
          fullText += `  作者声明：${item.authorStatement}\n`;
        }
        fullText += `\n`;
      });
    } else {
      fullText += `  暂无物品设定\n\n`;
    }

    // 1.6 剧情主支
    fullText += `【1.6 剧情主支】\n`;
    fullText += `  主线剧情：\n  ${book.mainPlot || '暂无主线'}\n\n`;
    fullText += `  支线剧情：\n`;
    if (book.subPlots && book.subPlots.length > 0) {
      book.subPlots.forEach((plot, idx) => {
        fullText += `  - 支线 ${idx + 1}：${plot.title}\n`;
        fullText += `    描述：${plot.description}\n`;
      });
      fullText += `\n`;
    } else {
      fullText += `  - 暂无支线剧情\n\n`;
    }

    // 1.7 撰写规则
    fullText += `【1.7 撰写规则】\n`;
    if (book.writingRules && book.writingRules.length > 0) {
      const outlineRules = book.writingRules.filter(r => r.type === 'outline');
      const bodyRules = book.writingRules.filter(r => r.type === 'body');

      fullText += `  * 大纲撰写规则：\n`;
      if (outlineRules.length > 0) {
        outlineRules.forEach((rule, idx) => {
          const scope = rule.isUniversal ? '通用' : `第 ${rule.startChapter || 1} 章 至 第 ${rule.endChapter || 100} 章`;
          fullText += `    - 规则 ${idx + 1} (范围: ${scope})：${rule.rule}\n`;
        });
      } else {
        fullText += `    - 暂无大纲撰写规则\n`;
      }

      fullText += `  * 正文撰写规则：\n`;
      if (bodyRules.length > 0) {
        bodyRules.forEach((rule, idx) => {
          const scope = rule.isUniversal ? '通用' : `第 ${rule.startChapter || 1} 章 至 第 ${rule.endChapter || 100} 章`;
          fullText += `    - 规则 ${idx + 1} (范围: ${scope})：${rule.rule}\n`;
        });
      } else {
        fullText += `    - 暂无正文撰写规则\n`;
      }
      fullText += `\n`;
    } else {
      fullText += `  暂无撰写规则\n\n`;
    }

    // 1.8 风格描点
    fullText += `【1.8 风格描点（文风模板）】\n`;
    fullText += `${book.styleAnchor || '暂无风格描点'}\n\n`;

    // 1.9 读者画像
    fullText += `【1.9 读者画像】\n`;
    fullText += `${book.readerPersona || '暂无读者画像'}\n\n`;


    // 2. 大纲（大纲，卷纲，章纲，草稿）
    fullText += `┌──────────────────────────────────────────┐\n`;
    fullText += `│                二、 大 纲 规 划           │\n`;
    fullText += `└──────────────────────────────────────────┘\n\n`;

    // 2.1 大纲
    fullText += `【2.1 全书大纲】\n`;
    fullText += `${book.fullOutline || '暂无全书大纲'}\n`;
    if (book.fullOutlineAuthorStatement) {
      fullText += `  * 作者声明：${book.fullOutlineAuthorStatement}\n`;
    }
    fullText += `\n`;

    // 2.2 卷纲
    fullText += `【2.2 卷纲规划】\n`;
    if (book.volumes && book.volumes.length > 0) {
      const sortedVolumes = [...book.volumes].sort((a, b) => (a.order || 0) - (b.order || 0));
      sortedVolumes.forEach(vol => {
        fullText += `  * 卷名：${vol.title}\n`;
        fullText += `    大纲：${vol.outline || '暂无'}\n`;
        
        // Find sub-volumes
        if (book.subVolumeOutlines && book.subVolumeOutlines.length > 0) {
          const subVols = book.subVolumeOutlines
            .filter(sub => sub.parentVolumeIds?.includes(vol.id))
            .sort((a, b) => (a.order || 0) - (b.order || 0));
          if (subVols.length > 0) {
            fullText += `    - 子卷大纲列表：\n`;
            subVols.forEach(sub => {
              fullText += `      - 子卷：${sub.title}\n`;
              fullText += `        内容：${sub.outline || '暂无'}\n`;
            });
          }
        }
        fullText += `\n`;
      });
    } else {
      fullText += `  暂无卷纲设定\n\n`;
    }

    // 2.3 章纲
    fullText += `【2.3 章纲规划与小节大纲】\n`;
    let hasSegmentsOrChapters = false;
    if (book.volumeSegments && book.volumeSegments.length > 0) {
      hasSegmentsOrChapters = true;
      fullText += `  * 分段小节：\n`;
      const sortedSegs = [...book.volumeSegments].sort((a, b) => (a.order || 0) - (b.order || 0));
      sortedSegs.forEach(seg => {
        fullText += `    - 小节：${seg.title}\n`;
        fullText += `      大纲：${seg.outline || '暂无'}\n`;

        // Find sub-segments
        if (book.subSegmentOutlines && book.subSegmentOutlines.length > 0) {
          const subSegs = book.subSegmentOutlines
            .filter(sub => sub.parentSegmentIds?.includes(seg.id))
            .sort((a, b) => (a.order || 0) - (b.order || 0));
          if (subSegs.length > 0) {
            fullText += `      - 子节大纲列表：\n`;
            subSegs.forEach(sub => {
              fullText += `        - 子节：${sub.title}\n`;
              fullText += `          内容：${sub.outline || '暂无'}\n`;
            });
          }
        }
      });
      fullText += `\n`;
    }

    if (book.chapters && book.chapters.length > 0) {
      hasSegmentsOrChapters = true;
      fullText += `  * 每一章详细章纲：\n`;
      const sortedChapters = [...book.chapters].sort((a, b) => (a.order || 0) - (b.order || 0));
      sortedChapters.forEach(c => {
        fullText += `    - 第 ${c.order || 1} 章 《${c.title}》：\n`;
        fullText += `      章纲：${c.outline || '（无）'}\n`;
      });
      fullText += `\n`;
    }

    if (!hasSegmentsOrChapters) {
      fullText += `  暂无章纲及小节规划\n\n`;
    }

    // 2.4 草稿
    fullText += `【2.4 大纲草稿】\n`;
    fullText += `${book.draftOutline || '暂无大纲草稿'}\n\n`;


    // 3. 正文（所有正文）
    fullText += `┌──────────────────────────────────────────┐\n`;
    fullText += `│                三、 小 说 正 文           │\n`;
    fullText += `└──────────────────────────────────────────┘\n\n`;

    if (book.chapters && book.chapters.length > 0) {
      const sortedChapters = [...book.chapters].sort((a, b) => (a.order || 0) - (b.order || 0));
      sortedChapters.forEach((c, idx) => {
        fullText += `============================================================\n`;
        fullText += `第 ${c.order || (idx + 1)} 章  《${c.title}》\n`;
        fullText += `============================================================\n`;
        fullText += `${c.content || '（暂无正文）'}\n\n\n`;
      });
    } else {
      fullText += `  暂无正文内容\n\n`;
    }

    try {
      // Stringify and base64-encode entire book state schema for faultless recovery on import
      const bookDataJson = JSON.stringify(book);
      const base64Data = btoa(unescape(encodeURIComponent(bookDataJson)));
      fullText += `\n\n============================================================\n`;
      fullText += `=== 系统导入校验数据（请勿编辑修改以下内容） ===\n`;
      fullText += `@@@NOVELIST_METADATA_START@@@\n${base64Data}\n@@@NOVELIST_METADATA_END@@@\n`;
      fullText += `============================================================\n`;
    } catch (err) {
      console.error("Failed to append structural backplane metadata on export", err);
    }

    const blob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${book.title}_完整小说企划及正文.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setIsExportModalOpen(false);
  };

  // 2. 导出正文 (只提取全书各章节正文)
  const handleExportBodyOnly = () => {
    if (!book) return;
    let fullText = `============================================================\n`;
    fullText += `《${book.title}》 - 正文纯享版\n`;
    fullText += `导出时间：${new Date().toLocaleString()}\n`;
    fullText += `总章节数：${(book.chapters || []).length} 章\n`;
    fullText += `============================================================\n\n`;

    if (book.chapters && book.chapters.length > 0) {
      const sortedChapters = [...book.chapters].sort((a, b) => (a.order || 0) - (b.order || 0));
      sortedChapters.forEach((c, idx) => {
        const orderNum = c.order || (idx + 1);
        fullText += `============================================================\n`;
        fullText += `第 ${orderNum} 章  《${c.title}》\n`;
        fullText += `============================================================\n\n`;
        fullText += `${c.content ? c.content.trim() : '（暂无正文）'}\n\n\n`;
      });
    } else {
      fullText += `（当前书籍暂无任何章节正文）\n`;
    }

    const blob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${book.title}_正文合集.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setIsExportModalOpen(false);
  };

  // 3. 计算前文摘要数据：核心宪章 + 总纲 + 未被总纲覆盖的大纲 + 未被总纲与大纲覆盖的卷纲 + 未被更高维度覆盖的段纲 + 未被更高维度覆盖的章纲 + 最后一章达标正文（字数≥1000字）（优先级：总纲＞大纲＞卷纲＞段纲＞章纲，后续不参与产出）
  // 可选传入 upToChapterOrder：若指定，则只提取该章节序号之前的内容（供单章前文提要/概要提炼使用）
  const getStorySummaryData = (upToChapterOrder?: number) => {
    if (!book) return { text: '', stats: { grandCount: 0, grandRanges: [], macroCount: 0, macroRanges: [], volumeCount: 0, volumeRanges: [], segmentCount: 0, segmentRanges: [], chapterCount: 0, chapterRangeStr: '无', lastQualifiedChapterTitle: '无', lastQualifiedOrder: 0, lastQualifiedWords: 0, hasLastQualifiedContent: false } };

    if (upToChapterOrder !== undefined && upToChapterOrder <= 1) {
      const initText = `《${book.title}》 - 本书第 1 章前文摘要：\n当前为全书第 1 章（开篇第一章），暂无前序已发生剧情，故事将从本章正式展开。`;
      return {
        text: initText,
        stats: { grandCount: 0, grandRanges: [], macroCount: 0, macroRanges: [], volumeCount: 0, volumeRanges: [], segmentCount: 0, segmentRanges: [], chapterCount: 0, chapterRangeStr: '无', lastQualifiedChapterTitle: '无', lastQualifiedOrder: 0, lastQualifiedWords: 0, hasLastQualifiedContent: false }
      };
    }

    let fullText = `============================================================\n`;
    fullText += `《${book.title}》 - ${upToChapterOrder ? `第 ${upToChapterOrder} 章` : '全书'}前文摘要与核心骨架提取\n`;
    fullText += `导出时间：${new Date().toLocaleString()}\n`;
    fullText += `提取规则：核心宪章 + 总纲 + 未被总纲覆盖的大纲 + 未被总纲与大纲覆盖的卷纲 + 未被更高维度覆盖的段纲 + 未被更高维度覆盖的章纲 + 最后一章达标正文（字数≥1000字）（优先级：总纲＞大纲＞卷纲＞段纲＞章纲，后续不参与产出）\n`;
    if (upToChapterOrder) {
      fullText += `截取范围：仅包含第 ${upToChapterOrder} 章之前已策划/写作的内容\n`;
    }
    fullText += `============================================================\n\n`;

    // 1. 核心宪章
    fullText += `┌──────────────────────────────────────────┐\n`;
    fullText += `│                一、 核 心 宪 章           │\n`;
    fullText += `└──────────────────────────────────────────┘\n\n`;
    fullText += `${book.constitution ? book.constitution.trim() : '（暂无核心宪章）'}\n`;
    if (book.constitutionAuthorStatement) {
      fullText += `\n【作者声明】\n${book.constitutionAuthorStatement.trim()}\n`;
    }
    fullText += `\n\n`;

    const coveredChapters = new Set<number>();

    // 2. 总纲规划 (优先级最高：每个总纲覆盖1620章，包含3个大纲 / 18卷卷纲)
    const validGrands = (book.grandOutlines || [])
      .filter(g => g.outline && g.outline.trim().length > 0)
      .filter(g => {
        if (!upToChapterOrder) return true;
        let startCh = ((g.order || 1) - 1) * 1620 + 1;
        const titleMatch = g.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
        if (titleMatch) startCh = parseInt(titleMatch[1], 10);
        return startCh < upToChapterOrder;
      })
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    const exportedGrands: Array<{ order: number; title: string; startChapter: number; endChapter: number; outline: string }> = [];

    validGrands.forEach(gr => {
      let startCh = ((gr.order || 1) - 1) * 1620 + 1;
      let endCh = (gr.order || 1) * 1620;

      const titleMatch = gr.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
      if (titleMatch) {
        startCh = parseInt(titleMatch[1], 10);
        endCh = parseInt(titleMatch[2], 10);
      }

      if (upToChapterOrder) {
        endCh = Math.min(endCh, upToChapterOrder - 1);
      }

      for (let ch = startCh; ch <= endCh; ch++) {
        coveredChapters.add(ch);
      }

      exportedGrands.push({
        order: gr.order || 1,
        title: gr.title,
        startChapter: startCh,
        endChapter: endCh,
        outline: gr.outline || ''
      });
    });

    fullText += `┌──────────────────────────────────────────┐\n`;
    fullText += `│                二、 总 纲 规 划           │\n`;
    fullText += `└──────────────────────────────────────────┘\n\n`;
    if (exportedGrands.length > 0) {
      exportedGrands.forEach(eg => {
        fullText += `【总纲：${eg.title}】(涵盖第 ${eg.startChapter} 章 至 第 ${eg.endChapter} 章)\n`;
        fullText += `${eg.outline.trim()}\n\n`;
      });
    } else {
      fullText += `（暂无已生成的总纲）\n\n`;
    }

    // 3. 大纲规划 (优先级第二：每个大纲覆盖540章，未被总纲覆盖的部分)
    const validMacros = (book.macroOutlines || [])
      .filter(m => m.outline && m.outline.trim().length > 0)
      .filter(m => {
        if (!upToChapterOrder) return true;
        let startCh = ((m.order || 1) - 1) * 540 + 1;
        const titleMatch = m.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
        if (titleMatch) startCh = parseInt(titleMatch[1], 10);
        return startCh < upToChapterOrder;
      })
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    const exportedMacros: Array<{ order: number; title: string; startChapter: number; endChapter: number; outline: string }> = [];

    validMacros.forEach(ma => {
      let startCh = ((ma.order || 1) - 1) * 540 + 1;
      let endCh = (ma.order || 1) * 540;

      const titleMatch = ma.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
      if (titleMatch) {
        startCh = parseInt(titleMatch[1], 10);
        endCh = parseInt(titleMatch[2], 10);
      }

      if (upToChapterOrder) {
        endCh = Math.min(endCh, upToChapterOrder - 1);
      }

      let isFullyCovered = true;
      for (let ch = startCh; ch <= endCh; ch++) {
        if (!coveredChapters.has(ch)) {
          isFullyCovered = false;
          break;
        }
      }

      if (!isFullyCovered) {
        for (let ch = startCh; ch <= endCh; ch++) {
          coveredChapters.add(ch);
        }
        exportedMacros.push({
          order: ma.order || 1,
          title: ma.title,
          startChapter: startCh,
          endChapter: endCh,
          outline: ma.outline || ''
        });
      }
    });

    fullText += `┌──────────────────────────────────────────┐\n`;
    fullText += `│          三、 未被总纲覆盖的大纲         │\n`;
    fullText += `└──────────────────────────────────────────┘\n\n`;
    if (exportedMacros.length > 0) {
      exportedMacros.forEach(em => {
        fullText += `【大纲：${em.title}】(涵盖第 ${em.startChapter} 章 至 第 ${em.endChapter} 章)\n`;
        fullText += `${em.outline.trim()}\n\n`;
      });
    } else {
      fullText += `（无未被总纲覆盖的大纲）\n\n`;
    }

    // 4. 卷纲规划 (优先级第三：每个卷纲覆盖90章，未被总纲与大纲覆盖的部分)
    const validVolumes = (book.volumes || [])
      .filter(v => v.outline && v.outline.trim().length > 0)
      .filter(v => {
        if (!upToChapterOrder) return true;
        let startCh = ((v.order || 1) - 1) * 90 + 1;
        const titleMatch = v.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
        if (titleMatch) startCh = parseInt(titleMatch[1], 10);
        return startCh < upToChapterOrder;
      })
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    const exportedVolumes: Array<{ order: number; title: string; startChapter: number; endChapter: number; outline: string }> = [];

    validVolumes.forEach(vol => {
      let startCh = ((vol.order || 1) - 1) * 90 + 1;
      let endCh = (vol.order || 1) * 90;
      
      const titleMatch = vol.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
      if (titleMatch) {
        startCh = parseInt(titleMatch[1], 10);
        endCh = parseInt(titleMatch[2], 10);
      }

      if (upToChapterOrder) {
        endCh = Math.min(endCh, upToChapterOrder - 1);
      }

      let isFullyCovered = true;
      for (let ch = startCh; ch <= endCh; ch++) {
        if (!coveredChapters.has(ch)) {
          isFullyCovered = false;
          break;
        }
      }

      if (!isFullyCovered) {
        for (let ch = startCh; ch <= endCh; ch++) {
          coveredChapters.add(ch);
        }
        exportedVolumes.push({
          order: vol.order || 1,
          title: vol.title,
          startChapter: startCh,
          endChapter: endCh,
          outline: vol.outline || ''
        });
      }
    });

    fullText += `┌──────────────────────────────────────────┐\n`;
    fullText += `│      四、 未被总纲与大纲覆盖的卷纲       │\n`;
    fullText += `└──────────────────────────────────────────┘\n\n`;
    if (exportedVolumes.length > 0) {
      exportedVolumes.forEach(ev => {
        fullText += `【卷纲：${ev.title}】(涵盖第 ${ev.startChapter} 章 至 第 ${ev.endChapter} 章)\n`;
        fullText += `${ev.outline.trim()}\n\n`;
      });
    } else {
      fullText += `（无未被总纲与大纲覆盖的卷纲）\n\n`;
    }

    // 5. 段纲规划 (优先级第四：每个段纲覆盖15章，未被更高维度覆盖的部分)
    const validSegments = (book.volumeSegments || [])
      .filter(seg => seg.outline && seg.outline.trim().length > 0)
      .filter(seg => {
        if (!upToChapterOrder) return true;
        let startCh = ((seg.order || 1) - 1) * 15 + 1;
        const titleMatch = seg.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
        if (titleMatch) startCh = parseInt(titleMatch[1], 10);
        return startCh < upToChapterOrder;
      })
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    const exportedSegments: Array<{ order: number; title: string; startChapter: number; endChapter: number; outline: string }> = [];

    validSegments.forEach(seg => {
      let startCh = ((seg.order || 1) - 1) * 15 + 1;
      let endCh = (seg.order || 1) * 15;

      const titleMatch = seg.title.match(/第?\s*(\d+)\s*[~～-]\s*(\d+)\s*章?/);
      if (titleMatch) {
        startCh = parseInt(titleMatch[1], 10);
        endCh = parseInt(titleMatch[2], 10);
      }

      if (upToChapterOrder) {
        endCh = Math.min(endCh, upToChapterOrder - 1);
      }

      let isFullyCovered = true;
      for (let ch = startCh; ch <= endCh; ch++) {
        if (!coveredChapters.has(ch)) {
          isFullyCovered = false;
          break;
        }
      }

      if (!isFullyCovered) {
        for (let ch = startCh; ch <= endCh; ch++) {
          coveredChapters.add(ch);
        }
        exportedSegments.push({
          order: seg.order || 1,
          title: seg.title,
          startChapter: startCh,
          endChapter: endCh,
          outline: seg.outline || ''
        });
      }
    });

    fullText += `┌──────────────────────────────────────────┐\n`;
    fullText += `│       五、 未被更高维度覆盖的段纲        │\n`;
    fullText += `└──────────────────────────────────────────┘\n\n`;
    if (exportedSegments.length > 0) {
      exportedSegments.forEach(es => {
        fullText += `【段纲：${es.title}】(涵盖第 ${es.startChapter} 章 至 第 ${es.endChapter} 章)\n`;
        fullText += `${es.outline.trim()}\n\n`;
      });
    } else {
      fullText += `（无未被更高维度覆盖的段纲）\n\n`;
    }

    // 6. 章纲规划 (优先级第五：单章章纲，未被更高维度覆盖的部分)
    const sortedChapters = [...(book.chapters || [])]
      .filter((ch, idx) => {
        if (!upToChapterOrder) return true;
        const orderNum = ch.order || (idx + 1);
        return orderNum < upToChapterOrder;
      })
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    const exportedChapters: Array<{ order: number; title: string; outline: string }> = [];

    sortedChapters.forEach((ch, idx) => {
      const orderNum = ch.order || (idx + 1);
      const isCovered = coveredChapters.has(orderNum);
      if (!isCovered) {
        exportedChapters.push({
          order: orderNum,
          title: ch.title,
          outline: ch.outline ? ch.outline.trim() : '（暂无章纲）'
        });
      }
    });

    fullText += `┌──────────────────────────────────────────┐\n`;
    fullText += `│        六、 未被更高维度覆盖的章纲       │\n`;
    fullText += `└──────────────────────────────────────────┘\n\n`;
    if (exportedChapters.length > 0) {
      exportedChapters.forEach(ec => {
        fullText += `【第 ${ec.order} 章 《${ec.title}》章纲】\n`;
        fullText += `${ec.outline}\n\n`;
      });
    } else {
      fullText += `（无未被更高维度覆盖的单章章纲）\n\n`;
    }

    // 7. 最后一章达标正文（字数超过1000字的正文）
    let lastQualifiedChapter: Chapter | null = null;
    for (let i = sortedChapters.length - 1; i >= 0; i--) {
      const ch = sortedChapters[i];
      const charLength = (ch.content || '').trim().length;
      if (charLength >= 1000) {
        lastQualifiedChapter = ch;
        break;
      }
    }

    fullText += `┌──────────────────────────────────────────┐\n`;
    fullText += `│       七、 最后一章达标正文（≥1000字）    │\n`;
    fullText += `└──────────────────────────────────────────┘\n\n`;
    if (lastQualifiedChapter) {
      const qOrder = lastQualifiedChapter.order || (sortedChapters.indexOf(lastQualifiedChapter) + 1);
      const qLength = (lastQualifiedChapter.content || '').trim().length;
      fullText += `【第 ${qOrder} 章 《${lastQualifiedChapter.title}》 达标正文】(正文字数：${qLength} 字)\n`;
      fullText += `============================================================\n`;
      fullText += `${lastQualifiedChapter.content ? lastQualifiedChapter.content.trim() : ''}\n\n`;
    } else {
      fullText += `（全书暂无字数达到1000字的达标章节正文）\n\n`;
    }

    const chapterRangeStr = exportedChapters.length > 0
      ? (exportedChapters.length === 1 ? `第 ${exportedChapters[0].order} 章` : `第 ${exportedChapters[0].order}～${exportedChapters[exportedChapters.length - 1].order} 章`)
      : '无';

    const qOrder = lastQualifiedChapter ? (lastQualifiedChapter.order || (sortedChapters.indexOf(lastQualifiedChapter) + 1)) : 0;
    const qWords = lastQualifiedChapter ? (lastQualifiedChapter.content || '').trim().length : 0;
    const lastQualifiedChapterInfo = lastQualifiedChapter
      ? `第 ${qOrder} 章 《${lastQualifiedChapter.title}》 (${qWords}字 / 达标)`
      : '暂无达标正文 (无章节≥1000字)';

    return {
      text: fullText,
      stats: {
        grandCount: exportedGrands.length,
        grandRanges: exportedGrands.map(g => `${g.startChapter}～${g.endChapter}章`),
        macroCount: exportedMacros.length,
        macroRanges: exportedMacros.map(m => `${m.startChapter}～${m.endChapter}章`),
        volumeCount: exportedVolumes.length,
        volumeRanges: exportedVolumes.map(v => `${v.startChapter}～${v.endChapter}章`),
        segmentCount: exportedSegments.length,
        segmentRanges: exportedSegments.map(s => `${s.startChapter}～${s.endChapter}章`),
        chapterCount: exportedChapters.length,
        chapterRangeStr,
        lastQualifiedChapterTitle: lastQualifiedChapterInfo,
        lastQualifiedOrder: qOrder,
        lastQualifiedWords: qWords,
        hasLastQualifiedContent: !!lastQualifiedChapter
      }
    };
  };

  // 生成单章前文概要（约300字）
  const handleGenerateChapterPreviousSummary = async (targetChapterIdx?: number) => {
    const targetIdx = targetChapterIdx !== undefined ? targetChapterIdx : currentChapterIndex;
    if (!book || !book.chapters[targetIdx]) return;
    const targetChapter = book.chapters[targetIdx];
    const targetOrder = targetChapter.order || (targetIdx + 1);

    if (targetOrder <= 1) {
      const startSummary = "本书第 1 章为全书故事开篇起点。目前暂无前序已发生的剧情事件，故事将从本章正式展开。";
      const updated = [...book.chapters];
      updated[targetIdx] = { ...updated[targetIdx], previousSummary: startSummary };
      updateBook({ chapters: updated });
      if (targetIdx === currentChapterIndex) {
        setEditingPreviousSummaryContent(startSummary);
      }
      return;
    }

    setIsGeneratingPreviousSummary(true);
    try {
      const summaryData = getStorySummaryData(targetOrder);
      const res = await fetch('/api/ai/generate-chapter-previous-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookTitle: book.title,
          chapterIndex: targetIdx,
          chapterOrder: targetOrder,
          chapterTitle: targetChapter.title,
          storySummary: summaryData.text,
          modelConfig: activeModel
        })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || '生成前文概要失败');
      }

      const data = await res.json();
      if (data && data.summary) {
        const updated = [...book.chapters];
        updated[targetIdx] = { ...updated[targetIdx], previousSummary: data.summary };
        updateBook({ chapters: updated });
        if (targetIdx === currentChapterIndex) {
          setEditingPreviousSummaryContent(data.summary);
        }
        deductQuota(data.summary.length || 300);
      }
    } catch (err: any) {
      console.error("生成前文概要失败:", err);
      alert("生成前文概要失败: " + (err.message || '网络或接口异常'));
    } finally {
      setIsGeneratingPreviousSummary(false);
    }
  };

  const handleExportStorySummary = () => {
    const summaryData = getStorySummaryData();
    if (!summaryData.text) return;

    const blob = new Blob([summaryData.text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${book?.title || '小说'}_前文摘要与核心骨架.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setIsExportModalOpen(false);
  };

  // 4. 导出全书压缩包 (分层目录与纯文本归档)
  const handleDownloadZip = async () => {
    if (!book) return;
    setIsGeneratingZip(true);
    setZipProgressStatus('正在初始化目录结构...');

    try {
      const zip = new JSZip();

      const sanitize = (name: string): string => {
        if (!name) return '未命名';
        return name.replace(/[/\\:*?"<>|]/g, '_').trim() || '未命名';
      };

      // 1. 宪章文件夹 (包含设定、人设、物品、剧情主支、核心宪章、撰写规则、风格描点、读者画像、本书立意、前文提要等)
      setZipProgressStatus('正在归档【宪章】各细分文本框...');
      const constitutionFolder = zip.folder("宪章");
      if (constitutionFolder) {
        // 1.1 核心宪章文件夹
        const coreFolder = constitutionFolder.folder("核心宪章");
        if (coreFolder) {
          coreFolder.file("核心宪章.txt", book.constitution || "（暂无核心宪章内容）");
          if (book.constitutionAuthorStatement) {
            coreFolder.file("核心宪章作者声明.txt", book.constitutionAuthorStatement);
          }
        }

        // 1.2 设定文件夹 (每个设定卡片存储为独立纯文本 txt)
        const settingsFolder = constitutionFolder.folder("设定");
        if (settingsFolder) {
          if (book.settingsCards && book.settingsCards.length > 0) {
            book.settingsCards.forEach((card, idx) => {
              const fname = `设定_${idx + 1}_${sanitize(card.title || '未命名设定')}.txt`;
              const content = `【设定名称】：${card.title}\n\n【设定描述】：\n${card.description || '（暂无描述）'}\n`;
              settingsFolder.file(fname, content);
            });
          } else {
            settingsFolder.file("说明.txt", "（当前暂无细化设定卡片）");
          }
        }

        // 1.3 人设文件夹 (每个人设卡片存储为独立纯文本 txt)
        const charactersFolder = constitutionFolder.folder("人设");
        if (charactersFolder) {
          if (book.characters && book.characters.length > 0) {
            book.characters.forEach((char, idx) => {
              const fname = `人设_${idx + 1}_${sanitize(char.name || '未命名角色')}.txt`;
              let content = `【角色姓名】：${char.name}\n`;
              if (char.authorStatement) {
                content += `【作者声明】：${char.authorStatement}\n`;
              }
              content += `\n【角色简介】：\n${char.description || '（暂无描述）'}\n`;
              charactersFolder.file(fname, content);
            });
          } else {
            charactersFolder.file("说明.txt", "（当前暂无角色人设信息）");
          }
        }

        // 1.4 物品文件夹 (每个物品卡片存储为独立纯文本 txt)
        const itemsFolder = constitutionFolder.folder("物品");
        if (itemsFolder) {
          if (book.items && book.items.length > 0) {
            book.items.forEach((item, idx) => {
              const fname = `物品_${idx + 1}_${sanitize(item.name || '未命名物品')}.txt`;
              let content = `【物品名称】：${item.name}\n`;
              if (item.authorStatement) {
                content += `【作者声明】：${item.authorStatement}\n`;
              }
              content += `\n【物品描述】：\n${item.description || '（暂无描述）'}\n`;
              itemsFolder.file(fname, content);
            });
          } else {
            itemsFolder.file("说明.txt", "（当前暂无物品道具设定）");
          }
        }

        // 1.5 剧情主支文件夹 (主线剧情.txt 及 各支线.txt)
        const plotFolder = constitutionFolder.folder("剧情主支");
        if (plotFolder) {
          plotFolder.file("主线剧情.txt", `【主线剧情规划】：\n\n${book.mainPlot || '（暂无主线剧情）'}\n`);
          if (book.subPlots && book.subPlots.length > 0) {
            book.subPlots.forEach((plot, idx) => {
              const fname = `支线_${idx + 1}_${sanitize(plot.title || '未命名支线')}.txt`;
              const content = `【支线名称】：${plot.title}\n\n【支线描述】：\n${plot.description || '（暂无描述）'}\n`;
              plotFolder.file(fname, content);
            });
          } else {
            plotFolder.file("支线说明.txt", "（当前暂无支线剧情规划）");
          }
        }

        // 1.6 撰写规则文件夹 (大纲撰写规则.txt 和 正文撰写规则.txt)
        const rulesFolder = constitutionFolder.folder("撰写规则");
        if (rulesFolder) {
          const outlineRules = (book.writingRules || []).filter(r => r.type === 'outline');
          const bodyRules = (book.writingRules || []).filter(r => r.type === 'body');

          let outlineRuleText = `【大纲撰写规则汇总】：\n\n`;
          if (outlineRules.length > 0) {
            outlineRules.forEach((rule, idx) => {
              const scope = rule.isUniversal ? '通用规则' : `第 ${rule.startChapter || 1} 章 至 第 ${rule.endChapter || 100} 章`;
              outlineRuleText += `规则 ${idx + 1} (${scope})：\n${rule.rule}\n\n`;
            });
          } else {
            outlineRuleText += `（当前暂无大纲撰写规则）\n`;
          }
          rulesFolder.file("大纲撰写规则.txt", outlineRuleText);

          let bodyRuleText = `【正文撰写规则汇总】：\n\n`;
          if (bodyRules.length > 0) {
            bodyRules.forEach((rule, idx) => {
              const scope = rule.isUniversal ? '通用规则' : `第 ${rule.startChapter || 1} 章 至 第 ${rule.endChapter || 100} 章`;
              bodyRuleText += `规则 ${idx + 1} (${scope})：\n${rule.rule}\n\n`;
            });
          } else {
            bodyRuleText += `（当前暂无正文撰写规则）\n`;
          }
          rulesFolder.file("正文撰写规则.txt", bodyRuleText);
        }

        // 1.7 风格描点文件夹
        const styleFolder = constitutionFolder.folder("风格描点");
        if (styleFolder) {
          styleFolder.file("风格描点.txt", book.styleAnchor || "（暂无风格描点设定）");
        }

        // 1.8 读者画像文件夹
        const readerFolder = constitutionFolder.folder("读者画像");
        if (readerFolder) {
          readerFolder.file("读者画像.txt", book.readerPersona || "（暂无读者画像设定）");
        }

        // 1.9 本书立意文件夹
        const intentionFolder = constitutionFolder.folder("本书立意");
        if (intentionFolder) {
          intentionFolder.file("本书立意.txt", book.coreIntention || "（暂无本书立意设定）");
        }

        // 1.10 前文提要与摘要文件夹
        const summaryFolder = constitutionFolder.folder("前文提要");
        if (summaryFolder) {
          summaryFolder.file("前文提要.txt", book.fullOutline || "（暂无前文提要内容）");
          if (book.fullOutlineAuthorStatement) {
            summaryFolder.file("前文提要作者声明.txt", book.fullOutlineAuthorStatement);
          }
          if (book.previousStorySummary) {
            summaryFolder.file("前文摘要.txt", book.previousStorySummary);
          }
        }
      }

      // 2. 大纲文件夹 (细分总纲/大纲/卷纲/段纲/章纲/后续文件夹)
      setZipProgressStatus('正在归档【大纲】各维度规划数据...');
      const outlineFolder = zip.folder("大纲");
      if (outlineFolder) {
        // 2.1 总纲文件夹
        const grandFolder = outlineFolder.folder("总纲");
        if (grandFolder) {
          if (book.grandOutlines && book.grandOutlines.length > 0) {
            book.grandOutlines.forEach((grand, idx) => {
              const fname = `${sanitize(grand.title || `第${grand.order || idx + 1}篇总纲`)}.txt`;
              const content = `${grand.title}\n\n${grand.outline || '（暂无总纲内容）'}\n`;
              grandFolder.file(fname, content);
            });
          } else {
            grandFolder.file("说明.txt", "（当前暂无总纲内容）");
          }
        }

        // 2.2 大纲文件夹
        const macroFolder = outlineFolder.folder("大纲");
        if (macroFolder) {
          if (book.macroOutlines && book.macroOutlines.length > 0) {
            book.macroOutlines.forEach((macro, idx) => {
              const fname = `${sanitize(macro.title || `第${macro.order || idx + 1}篇大纲`)}.txt`;
              const content = `${macro.title}\n\n${macro.outline || '（暂无大纲内容）'}\n`;
              macroFolder.file(fname, content);
            });
          } else {
            macroFolder.file("说明.txt", "（当前暂无大纲内容）");
          }
        }

        // 2.3 卷纲文件夹
        const volumeFolder = outlineFolder.folder("卷纲");
        if (volumeFolder) {
          if (book.volumes && book.volumes.length > 0) {
            book.volumes.forEach((vol, idx) => {
              const fname = `${sanitize(vol.title || `第${vol.order || idx + 1}卷`)}.txt`;
              let content = `${vol.title}\n\n${vol.outline || '（暂无卷纲内容）'}\n`;
              if (book.subVolumeOutlines && book.subVolumeOutlines.length > 0) {
                const subVols = book.subVolumeOutlines.filter(s => s.parentVolumeIds?.includes(vol.id));
                if (subVols.length > 0) {
                  content += `\n--------------------\n【子卷大纲列表】：\n`;
                  subVols.forEach(sub => {
                    content += `\n* 子卷：${sub.title}\n${sub.outline || '暂无'}\n`;
                  });
                }
              }
              volumeFolder.file(fname, content);
            });
          } else {
            volumeFolder.file("说明.txt", "（当前暂无卷纲内容）");
          }
        }

        // 2.4 段纲文件夹
        const segmentFolder = outlineFolder.folder("段纲");
        if (segmentFolder) {
          if (book.volumeSegments && book.volumeSegments.length > 0) {
            book.volumeSegments.forEach((seg, idx) => {
              const fname = `${sanitize(seg.title || `第${seg.order || idx + 1}段`)}.txt`;
              let content = `${seg.title}\n\n${seg.outline || '（暂无段纲内容）'}\n`;
              if (book.subSegmentOutlines && book.subSegmentOutlines.length > 0) {
                const subSegs = book.subSegmentOutlines.filter(s => s.parentSegmentIds?.includes(seg.id));
                if (subSegs.length > 0) {
                  content += `\n--------------------\n【子段大纲列表】：\n`;
                  subSegs.forEach(sub => {
                    content += `\n* 子节：${sub.title}\n${sub.outline || '暂无'}\n`;
                  });
                }
              }
              segmentFolder.file(fname, content);
            });
          } else {
            segmentFolder.file("说明.txt", "（当前暂无段纲内容）");
          }
        }

        // 2.5 章纲文件夹
        const chapterOutlineFolder = outlineFolder.folder("章纲");
        if (chapterOutlineFolder) {
          if (book.chapters && book.chapters.length > 0) {
            const sortedChapters = [...book.chapters].sort((a, b) => (a.order || 0) - (b.order || 0));
            sortedChapters.forEach((c, idx) => {
              const orderNum = c.order || (idx + 1);
              const titleStr = (c.title || `第${orderNum}章`).trim();
              const fname = /^第\s*\d+\s*[章回节话卷]/.test(titleStr)
                ? `${sanitize(titleStr)} 章纲.txt`
                : `第${orderNum}章 ${sanitize(titleStr)} 章纲.txt`;
              const content = `第 ${orderNum} 章 《${titleStr}》 章节大纲\n\n${c.outline || '（暂无章纲）'}\n`;
              chapterOutlineFolder.file(fname, content);
            });
          } else {
            chapterOutlineFolder.file("说明.txt", "（当前暂无章节大纲）");
          }
        }

        // 2.6 后续文件夹
        const futureFolder = outlineFolder.folder("后续");
        if (futureFolder) {
          let hasFutureContent = false;
          if (book.futureOutlines && book.futureOutlines.length > 0) {
            hasFutureContent = true;
            book.futureOutlines.forEach((item, idx) => {
              const fname = `后续规划_第${item.order || (idx + 1)}条_${sanitize(item.type)}_${sanitize(item.targetChapterScope || '未定范围')}.txt`;
              const content = `【序号】：第 ${item.order || (idx + 1)} 条\n【类型】：${item.type}\n【预计章节范围】：${item.targetChapterScope || '未指定'}\n【内容概括】：${item.summary || '无'}\n\n【场景画面】：\n${item.scene || '无'}\n\n【衔接说明】：\n${item.connectionNote || '无'}\n`;
              futureFolder.file(fname, content);
            });
          }
          if (book.draftOutline && book.draftOutline.trim().length > 0) {
            hasFutureContent = true;
            futureFolder.file("大纲草稿.txt", book.draftOutline);
          }
          if (!hasFutureContent) {
            futureFolder.file("说明.txt", "（当前暂无后续剧情规划或草稿）");
          }
        }
      }

      // 3. 正文文件夹 (没有细分文件夹，只有正文txt，用章节标题命名，比如第x章 标题名称)
      setZipProgressStatus('正在归档【正文】各章节纯文本...');
      const bodyFolder = zip.folder("正文");
      if (bodyFolder) {
        if (book.chapters && book.chapters.length > 0) {
          const sortedChapters = [...book.chapters].sort((a, b) => (a.order || 0) - (b.order || 0));
          sortedChapters.forEach((c, idx) => {
            const orderNum = c.order || (idx + 1);
            const titleStr = (c.title || `第${orderNum}章`).trim();
            const baseName = /^第\s*\d+\s*[章回节话卷]/.test(titleStr)
              ? sanitize(titleStr)
              : `第${orderNum}章 ${sanitize(titleStr)}`;
            const fname = `${baseName}.txt`;
            const content = c.content ? c.content.trim() : '（暂无正文）';
            bodyFolder.file(fname, content);
          });
        } else {
          bodyFolder.file("说明.txt", "（当前暂无任何章节正文）");
        }
      }

      setZipProgressStatus('正在生成并打包压缩 ZIP 文件...');
      const blob = await zip.generateAsync(
        { type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } },
        (metadata) => {
          setZipProgressStatus(`正在压缩打包中... ${Math.round(metadata.percent)}%`);
        }
      );

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${sanitize(book.title)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setIsZipExportModalOpen(false);
    } catch (err: any) {
      console.error("Failed to generate zip export:", err);
      alert("生成压缩包失败：" + (err?.message || "未知错误"));
    } finally {
      setIsGeneratingZip(false);
      setZipProgressStatus('');
    }
  };

  const handleExportWritingRulesOnly = () => {
    if (!book) return;
    const rules = book.writingRules || [];
    const outlineRules = rules.filter(r => r.type === 'outline');
    const bodyRules = rules.filter(r => r.type === 'body');

    let text = `《${book.title}》 的大纲与正文撰写规则\n`;
    text += `导出时间：${new Date().toLocaleString()}\n`;
    text += `==================================================\n\n`;

    text += `【一、大纲撰写规则】\n`;
    if (outlineRules.length === 0) {
      text += `（当前暂无大纲撰写规则）\n`;
    } else {
      outlineRules.forEach((rule, idx) => {
        text += `规则 ${idx + 1}：\n`;
        if (rule.isUniversal) {
          text += `  - 范围：通用大纲规则 (适用于所有章节)\n`;
        } else {
          text += `  - 范围：适用于第 ${rule.startChapter || 1} 章 至 第 ${rule.endChapter || 100} 章\n`;
        }
        text += `  - 内容：${rule.rule || '（（未输入任何规则内容））'}\n\n`;
      });
    }

    text += `\n【二、正文撰写规则】\n`;
    if (bodyRules.length === 0) {
      text += `（当前暂无正文撰写规则）\n`;
    } else {
      bodyRules.forEach((rule, idx) => {
        text += `规则 ${idx + 1}：\n`;
        if (rule.isUniversal) {
          text += `  - 范围：通用正文规则 (适用于所有章节)\n`;
        } else {
          text += `  - 范围：适用于第 ${rule.startChapter || 1} 章 至 第 ${rule.endChapter || 100} 章\n`;
        }
        text += `  - 内容：${rule.rule || '（（未输入任何规则内容））'}\n\n`;
      });
    }

    text += `==================================================\n`;

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `《${book.title}》撰写规则导出.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const splitParagraphs = () => {
    if (!book) return;
    const currentChapter = book.chapters[currentChapterIndex];
    if (!currentChapter || !currentChapter.content) {
      alert('当前正文无内容，无需分段。');
      return;
    }

    // Replace all '*' characters from the text and normalize line endings
    let cleanedContent = currentChapter.content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\*/g, '');

    // Dialogue introduction colon conversion (supports cross-line and same-line):
    // 1. Cross-line: xxxx，xxxxxx，xxxx：\n“xxxx” -> xxxx，xxxxxx，xxxx。\n“xxxx”
    // 2. Same-line:  xxxx，xxxxxx，xxxx：“xxxx”   -> xxxx，xxxxxx，xxxx。\n“xxxx”
    cleanedContent = cleanedContent.replace(
      /([”"」』][ \t\u3000\u00A0]*)?([^“”"「』。！？!?…\n]+?)([。！？!?…]*)[，,、;；]?[ \t\u3000\u00A0]*[：:][ \t\u3000\u00A0]*(?:\n+[ \t\u3000\u00A0]*|[ \t\u3000\u00A0]*)([“"「『])/g,
      (_match, prevQuote, narrative, trailingPunc, openingQuote) => {
        const puncPrefix = prevQuote ? prevQuote.trimEnd() + '\n' : '';
        let text = (narrative || '').trimEnd().replace(/[，,、;；]+$/, '');
        const endPunc = trailingPunc || '';
        if (endPunc) {
          text += endPunc;
        } else if (text) {
          text += '。';
        }
        return `${puncPrefix}${text}\n${openingQuote}`;
      }
    );

    const lines = cleanedContent.split('\n');
    const processedLines = lines.map(line => {
      let processedLine = line;

      // New Rule: Leading em-dash replacement
      if (processedLine.startsWith('——')) {
        processedLine = processedLine.slice(2);
      } else if (processedLine.replace(/^\s+/, '').startsWith('——')) {
        processedLine = processedLine.replace(/^\s*——/, '');
      }

      // Rule 3.1: Trailing em-dash replacement
      if (processedLine.endsWith('——')) {
        processedLine = processedLine.slice(0, -2) + '。';
      } else if (processedLine.replace(/\s+$/, '').endsWith('——')) {
        processedLine = processedLine.replace(/——\s*$/, '。');
      }

      // Rule 3.3: pattern replacement: xxxxxxx——xxxxxxx。 -> xxxxxxx，xxxxxxx
      const rule33Regex = /^([^—\s\n]+)——([^—。，,！？!?\n]+)。$/;
      if (rule33Regex.test(processedLine)) {
        processedLine = processedLine.replace(rule33Regex, '$1，$2');
      } else {
        // Rule 3.2: mid-line em-dash replacement: replace any remaining —— in the middle with ，
        processedLine = processedLine.replace(/——/g, '，');
      }

      // New Rule: Dialogue introduction colon conversion
      // 将 xxxx，xxxxxx，xxxx：“xxxx” 变为 xxxx，xxxxxx，xxxx。\n“xxxx”
      processedLine = processedLine.replace(
        /([”"」』][ \t\u3000\u00A0]*)?([^“”"「』。！？!?…\n]+?)([。！？!?…]*)[，,、;；]?[ \t\u3000\u00A0]*[：:][ \t\u3000\u00A0]*([“"「『])/g,
        (_match, prevQuote, narrative, trailingPunc, openingQuote) => {
          const puncPrefix = prevQuote ? prevQuote.trimEnd() + '\n' : '';
          let text = (narrative || '').trimEnd().replace(/[，,、;；]+$/, '');
          const endPunc = trailingPunc || '';
          if (endPunc) {
            text += endPunc;
          } else if (text) {
            text += '。';
          }
          return `${puncPrefix}${text}\n${openingQuote}`;
        }
      );

      // Only perform quote-splitting and punctuation-splitting if the line length > 20
      if (line.length > 20) {
        // Rule 1: Quote attribution split with comma to period conversion
        // "“...。”xxx，/：“...”" -> split at the dialogue transition
        processedLine = processedLine.replace(/(”[^“”\n]+)[，,]\s*(“[^”\n]+”)/g, '$1。\n$2');
      }

      const subParagraphs = processedLine.split('\n');
      const finalSubParagraphs = subParagraphs.map(rawSubLine => {
        let subLine = rawSubLine;
        // Strip leading em-dash at the sub-paragraph level too
        if (subLine.startsWith('——')) {
          subLine = subLine.slice(2);
        } else if (subLine.replace(/^\s+/, '').startsWith('——')) {
          subLine = subLine.replace(/^\s*——/, '');
        }

        if (subLine.length > 20) {
          let result = '';
          let inDblQuotes = false;
          let inSquareBrackets = false;
          let inParentheses = false;
          let inAltBrackets = false;

          const puncs = new Set(['。', '.', '？', '?', '！', '!']);
          const closingTags = new Set(['”', '】', '）', '］']);

          for (let i = 0; i < subLine.length; i++) {
            const char = subLine[i];
            result += char;

            // Track quote/bracket states
            if (char === '“') inDblQuotes = true;
            if (char === '”') inDblQuotes = false;
            if (char === '【') inSquareBrackets = true;
            if (char === '】') inSquareBrackets = false;
            if (char === '（') inParentheses = true;
            if (char === '）') inParentheses = false;
            if (char === '［') inAltBrackets = true;
            if (char === '］') inAltBrackets = false;

            const isInsidePair = inDblQuotes || inSquareBrackets || inParentheses || inAltBrackets;

            if (i < subLine.length - 1) {
              const nextChar = subLine[i + 1];

              // Case 1: Punctuation split
              if (puncs.has(char)) {
                // Rule 2: Check if char is '.' inside a number, and if so, don't split!
                let isDecimalPoint = false;
                if (char === '.') {
                  const isDigitBefore = i > 0 && /\d/.test(subLine[i - 1]);
                  const isDigitAfter = i < subLine.length - 1 && /\d/.test(subLine[i + 1]);
                  if (isDigitBefore || isDigitAfter) {
                    isDecimalPoint = true;
                  }
                }

                if (!isDecimalPoint && !isInsidePair && !closingTags.has(nextChar)) {
                  result += '\n';
                }
              }
              // Case 2: Closing symbol split
              else if (closingTags.has(char)) {
                // Look-back check to see if we closed a segment that terminated with punctuation
                let foundPunc = false;
                for (let j = i - 1; j >= 0; j--) {
                  const prevChar = subLine[j];
                  if (prevChar === '“' || prevChar === '【' || prevChar === '（' || prevChar === '［') {
                    break;
                  }
                  if (puncs.has(prevChar)) {
                    // Make sure the punctuation was not just a list dot/decimal point
                    let isDecimal = false;
                    if (prevChar === '.') {
                      const isDigitB = j > 0 && /\d/.test(subLine[j - 1]);
                      const isDigitA = j < subLine.length - 1 && /\d/.test(subLine[j + 1]);
                      if (isDigitB || isDigitA) {
                        isDecimal = true;
                      }
                    }
                    if (!isDecimal) {
                      foundPunc = true;
                      break;
                    }
                  }
                }

                // Standard split conditions on closing tags, but prevent splitting if followed by a word character (Rule 1 / dialogue cohesion)
                const isWordChar = /[\w\u4e00-\u9fa5\d]/.test(nextChar);
                if (foundPunc && !closingTags.has(nextChar) && !isWordChar) {
                  result += '\n';
                }
              }
            }
          }

          let subLines = result.split('\n');
          subLines = subLines.map((sLine, index) => {
            if (index === 0) {
              // Preserve leading indentation for the first sub-line
              return sLine.replace(/\s+$/, '');
            } else {
              // Trim all spaces for subsequent sub-lines
              return sLine.trim();
            }
          });

          // Clean up empty lines at the end
          while (subLines.length > 0 && subLines[subLines.length - 1] === '') {
            subLines.pop();
          }

          return subLines.join('\n');
        }
        return subLine;
      });

      return finalSubParagraphs.join('\n');
    });

    const updatedChapters = [...book.chapters];
    updatedChapters[currentChapterIndex] = {
      ...currentChapter,
      content: processedLines.join('\n')
    };

    updateBook({ chapters: updatedChapters });
  };

  const [isLongPress, setIsLongPress] = useState(false);
  const [longPressTimer, setLongPressTimer] = useState<any>(null);

  const startLongPress = () => {
    setIsLongPress(false);
    const timer = setTimeout(() => {
      setIsPromptEditorOpen(true);
      setIsLongPress(true);
    }, 600);
    setLongPressTimer(timer);
  };

  const endLongPress = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      setLongPressTimer(null);
    }
  };

  const handleClick = () => {
    if (!isLongPress && book) {
      const currentChapter = book.chapters[currentChapterIndex];
      const chapterNum = currentChapterIndex + 1;

      // 优先抽取大白话版本的章纲，没有才会抽取结构化版本的章纲
      const plain = getChapterPlainOutline(currentChapter).trim();
      const structured = getChapterStructuredOutline(currentChapter).trim();
      
      let chosenOutline = plain;
      if (!chosenOutline) {
        chosenOutline = structured;
      }

      // 如果大白话和结构化版本的章纲都低于200字，那么就会弹出提示
      if (chosenOutline.length < 200) {
        alert("本章章纲字数过少，无法生成本章正文");
        return;
      }

      let basePreset = (book.basePrompt && !book.basePrompt.includes('你是一个资深网络小说作家'))
        ? book.basePrompt
        : DEFAULT_WRITE_PRESET_PROMPT;
      basePreset = basePreset.trim();

      basePreset = basePreset.replace(/生成第\s*(x|X|\d+)(（[^)]*）|[(][^)]*[)])?\s*章/g, `生成第${chapterNum}章（本章）`);
      basePreset = basePreset.replace(/第\s*(x|X|\d+)(（[^)]*）|[(][^)]*[)])?\s*章/g, `第${chapterNum}章（本章）`);

      const chapterTitle = currentChapter?.title ? currentChapter.title.trim() : `第${chapterNum}章`;
      const outlineContent = [chapterTitle, chosenOutline].filter(Boolean).join('\n');

      const fullInstruction = (basePreset.endsWith('∶') || basePreset.endsWith(':'))
        ? `${basePreset}\n${outlineContent}`
        : `${basePreset}\n\n${outlineContent}`;

      setAssistantPendingPrompt(fullInstruction);
      setIsAssistantOpen(true);
    }
    setIsLongPress(false);
  };

  const [isContinueLongPress, setIsContinueLongPress] = useState(false);
  const [continueLongPressTimer, setContinueLongPressTimer] = useState<any>(null);

  const startContinueLongPress = () => {
    setIsContinueLongPress(false);
    const timer = setTimeout(() => {
      setIsContinuePromptEditorOpen(true);
      setIsContinueLongPress(true);
    }, 600);
    setContinueLongPressTimer(timer);
  };

  const endContinueLongPress = () => {
    if (continueLongPressTimer) {
      clearTimeout(continueLongPressTimer);
      setContinueLongPressTimer(null);
    }
  };

  const handleContinueClick = (e: any) => {
    if (!isContinueLongPress) {
      handleContinuePreset();
    }
    setIsContinueLongPress(false);
  };

  const handleShuliClick = async () => {
    if (!book || isGenerating || isOptimizing) return;
    
    // Save snapshot in history so users can Undo if they want to
    pushToHistory(book);

    setIsOptimizing(true);
    setOptimizingMessage('【AI 设定与大纲梳理】正在深度分析已写的所有章节大纲、正文与背景设定，为您自动归纳梳理并扩充核心世界观、大纲、人设、登场物品、主支情节及写作规则...');
    
    try {
      const response = await fetch('/api/ai/shuli', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullOutline: book.fullOutline,
          chapters: book.chapters,
          lastSyncedChapter: book.lastSyncedChapter || 0,
          currentLoreScope: {
            constitution: book.constitution,
            constitutionAuthorStatement: book.constitutionAuthorStatement,
            fullOutlineAuthorStatement: book.fullOutlineAuthorStatement,
            characters: book.characters || [],
            items: book.items || [],
            settingsCards: book.settingsCards || [],
            writingRules: book.writingRules || [],
            mainPlot: book.mainPlot || '',
            subPlots: book.subPlots || [],
            previousStorySummary: book.previousStorySummary || ''
          },
          modelConfig: activeModel
        })
      });

      if (!response.ok) {
        throw new Error(`梳理失败 (${response.status})`);
      }

      const updates = await response.json();
      const mergedLore = mergeLoreUpdates(updates, book);
      
      // Update the book state
      const finalBookState = { ...book, ...mergedLore };
      
      // Make sure constitution is updated too if returned
      if (updates.constitution !== undefined) {
        finalBookState.constitution = updates.constitution;
      }
      
      updateBook(finalBookState);
      
      setTimeout(() => {
        alert("✨ 梳理完成！已根据您目前已写的大纲和正文内容，自动归纳、丰富并补齐了核心设定（宪章、全书大纲、人设卡片、登场物品、主支情节与撰写规则）！您可以前往各模块查看更新内容。");
      }, 100);
      
    } catch (error: any) {
      console.error('Failed to run book streamline analysis:', error);
      alert(`❌ 梳理错误: ${error.message || error}`);
    } finally {
      setIsOptimizing(false);
    }
  };

  if (!book) return <div className="p-20 text-center text-gray-500 font-medium">Loading Book Context...</div>;

  return (
    <div className="h-screen flex flex-col bg-white overflow-hidden relative">
      {/* Undo / Redo Toast Notification */}
      {undoToastMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[120] bg-gray-900/90 text-white text-xs font-bold px-4 py-2 rounded-full shadow-lg backdrop-blur-xs flex items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-150 pointer-events-none">
          {undoToastMessage.includes('前进') ? (
            <Redo className="w-3.5 h-3.5 text-indigo-400" />
          ) : (
            <Undo className="w-3.5 h-3.5 text-indigo-400" />
          )}
          <span>{undoToastMessage}</span>
        </div>
      )}

      {/* Header */}
      <header className="h-14 border-b flex items-center justify-between px-3 sm:px-4 bg-white z-20">
        {/* Left Section: 返回书架 + 梳 + ai + 撤回 + 前进 紧凑均匀排列 */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          <button 
            type="button"
            id="btn-header-back-shelf"
            onClick={() => navigate('/')} 
            className="w-9 h-9 flex items-center justify-center text-gray-700 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer select-none shrink-0"
            title="返回书架"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          {/* 梳理设定按钮 */}
          <button
            type="button"
            id="btn-header-shuli"
            onClick={handleShuliClick}
            disabled={isGenerating || isOptimizing}
            className="h-9 px-3.5 rounded-full transition-all border shadow-xs text-xs font-bold active:scale-95 whitespace-nowrap bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 select-none cursor-pointer flex items-center justify-center shrink-0"
            title="梳理设定：根据现有大纲正文内容深度补充并自动提炼修缮世界观、大纲层级、人设、物品等，不会产生新章节"
          >
            {isOptimizing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 mr-1" />
            ) : null}
            <span>梳</span>
          </button>

          {/* AI 助手按钮 */}
          <button 
            type="button"
            id="btn-header-ai-assistant"
            onClick={() => setIsAssistantOpen(true)}
            className={cn(
              "h-9 px-3.5 rounded-full transition-all border shadow-xs text-xs font-bold active:scale-95 whitespace-nowrap flex items-center justify-center select-none cursor-pointer shrink-0",
              isAssistantOpen 
                ? "bg-indigo-600 text-white border-indigo-600 shadow-indigo-100" 
                : "bg-indigo-50 text-indigo-700 border-indigo-100 hover:bg-indigo-100"
            )}
            title="打开 AI 助手"
          >
            <span>ai</span>
          </button>

          {/* 撤回按钮 (Undo): 点击即可撤回一步，无需长按蓄力 */}
          <button 
            type="button"
            id="btn-header-undo"
            onClick={triggerUndo}
            disabled={bookHistory.length === 0 || isGenerating || isOptimizing}
            className={cn(
              "relative flex items-center justify-center w-9 h-9 rounded-full transition-all border outline-none select-none shrink-0",
              bookHistory.length === 0 || isGenerating || isOptimizing
                ? "bg-gray-50 text-gray-300 border-gray-150 cursor-not-allowed opacity-50"
                : "bg-white text-gray-600 border-gray-200 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 active:scale-95 cursor-pointer shadow-xs"
            )}
            title={bookHistory.length === 0 ? "暂无可撤回的改动" : `点击撤回一步 (当前记录 ${bookHistory.length} 步，最多保留100步)`}
          >
            <Undo className="w-4 h-4 text-indigo-600" />
            {bookHistory.length > 0 && (
              <span className="absolute -top-1 -right-1 bg-indigo-600 text-white text-[9px] min-w-[16px] h-[16px] px-1 rounded-full flex items-center justify-center font-bold shadow-xs pointer-events-none">
                {bookHistory.length}
              </span>
            )}
          </button>

          {/* 前进按钮 (Redo): 点击即可前进一步，无需长按蓄力 */}
          <button 
            type="button"
            id="btn-header-redo"
            onClick={triggerRedo}
            disabled={bookRedoHistory.length === 0 || isGenerating || isOptimizing}
            className={cn(
              "relative flex items-center justify-center w-9 h-9 rounded-full transition-all border outline-none select-none shrink-0",
              bookRedoHistory.length === 0 || isGenerating || isOptimizing
                ? "bg-gray-50 text-gray-300 border-gray-150 cursor-not-allowed opacity-50"
                : "bg-white text-gray-600 border-gray-200 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 active:scale-95 cursor-pointer shadow-xs"
            )}
            title={bookRedoHistory.length === 0 ? "暂无后续历史可前进" : `点击前进一步 (当前记录 ${bookRedoHistory.length} 步，最多保留100步)`}
          >
            <Redo className="w-4 h-4 text-indigo-600" />
            {bookRedoHistory.length > 0 && (
              <span className="absolute -top-1 -right-1 bg-indigo-600 text-white text-[9px] min-w-[16px] h-[16px] px-1 rounded-full flex items-center justify-center font-bold shadow-xs pointer-events-none">
                {bookRedoHistory.length}
              </span>
            )}
          </button>
        </div>

        {/* Right Section: 全屏 & 导出 */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button 
            type="button"
            id="btn-header-fullscreen"
            onClick={toggleFullscreen}
            className="w-9 h-9 flex items-center justify-center text-gray-600 hover:bg-gray-100 rounded-lg cursor-pointer select-none transition-colors"
            title={isFullscreen ? "退出全屏" : "全屏展示"}
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>

          <button 
            type="button"
            id="btn-header-export"
            onClick={() => setIsExportModalOpen(true)}
            className="flex items-center gap-1.5 px-3 h-9 text-xs sm:text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-lg cursor-pointer select-none transition-colors"
            title="选择导出小说、正文或前文摘要"
          >
            <Download className="w-4 h-4" />
            <span>导出</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 overflow-hidden relative flex flex-col bg-slate-50">
        <AnimatePresence mode="wait">
          {activeTab === 'constitution' && (
            <motion.div
              key="const"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              className="flex-1 flex flex-col overflow-hidden"
            >
              {/* Inner Tabs Header */}
              <div className="bg-white border-b px-6 py-2 flex gap-4 overflow-x-auto select-none no-scrollbar">
                {[
                  { id: 'charter', label: '宪章' },
                  { id: 'outline', label: '前文提要' },
                  { id: 'settings_cards', label: '设定卡片' },
                  { id: 'characters', label: '人设信息' },
                  { id: 'items', label: '物品列表' },
                  { id: 'plot', label: '剧情主支' },
                  { id: 'writing_rules', label: '撰写规则' },
                  { id: 'style_anchor', label: '风格描点' },
                  { id: 'reader_persona', label: '读者画像' },
                  { id: 'core_intention', label: '本书立意' }
                ].map(sub => (
                  <button 
                    key={sub.id}
                    onClick={() => setConstitutionSubTab(sub.id as any)}
                    className={cn(
                      "px-4 py-2 text-sm font-bold border-b-2 transition-all whitespace-nowrap",
                      constitutionSubTab === sub.id ? "border-indigo-600 text-indigo-600 font-black" : "border-transparent text-gray-500 hover:text-gray-700"
                    )}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 p-6 overflow-y-auto bg-slate-50">
                <div className="max-w-4xl mx-auto">
                  {constitutionSubTab === 'charter' ? (
                    <div className="space-y-6">
                      <div className="flex justify-between items-center bg-transparent">
                        <h3 className="text-lg font-bold flex items-center gap-2 text-gray-800">
                          <Shield className="w-5 h-5 text-indigo-600" />
                          小说核心宪章设定
                        </h3>
                        <button
                          onClick={() => triggerAuthorStatementLongPress('constitution')}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                        >
                          <Pin className="w-3.5 h-3.5" />
                          作者声明 / 宪章约束
                          {book.constitutionAuthorStatement ? (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse ml-1" />
                          ) : null}
                        </button>
                      </div>
                      
                      <p className="text-sm text-gray-500">在此输入小说的人物设定、金手指、核心力量体系、世界观规则。设定卡片的内容不能违背此核心宪章。</p>

                      <textarea
                        className="w-full h-[500px] p-6 bg-white border border-gray-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none resize-none shadow-sm text-sm leading-relaxed transition-all hover:shadow-md select-text"
                        style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
                        onTouchStart={e => e.stopPropagation()}
                        onTouchMove={e => e.stopPropagation()}
                        onTouchEnd={e => e.stopPropagation()}
                        onMouseDown={e => e.stopPropagation()}
                        onMouseMove={e => e.stopPropagation()}
                        onMouseUp={e => e.stopPropagation()}
                        value={book.constitution}
                        onChange={e => updateBook({ constitution: e.target.value })}
                        placeholder="输入小说核心宪章规则..."
                      />

                      {book.constitutionAuthorStatement && (
                        <div className="bg-amber-50/50 border border-amber-200/60 rounded-2xl p-4 flex gap-3 text-xs text-amber-850 leading-relaxed shadow-sm">
                          <Pin className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-extrabold text-amber-900">核心宪章作者约束声明：</span>
                            {book.constitutionAuthorStatement}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : constitutionSubTab === 'outline' ? (
                    <div className="space-y-6">
                      {renderSyncChapterConfig()}
                      <div className="flex justify-between items-center bg-transparent">
                        <h3 className="text-lg font-bold flex items-center gap-2 text-gray-800">
                          <Layout className="w-5 h-5 text-indigo-600" />
                          前文提要
                        </h3>
                        <button
                          onClick={() => triggerAuthorStatementLongPress('fullOutline')}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                        >
                          <Pin className="w-3.5 h-3.5" />
                          作者声明 / 提要约束
                          {book.fullOutlineAuthorStatement ? (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse ml-1" />
                          ) : null}
                        </button>
                      </div>
                      <p className="text-sm text-gray-500">记录全书此前剧情概要与主要节奏发展提要。</p>
                      <textarea
                        className="w-full h-[540px] p-6 bg-white border border-gray-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none resize-none shadow-sm text-sm leading-relaxed select-text"
                        style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
                        onTouchStart={e => e.stopPropagation()}
                        onTouchMove={e => e.stopPropagation()}
                        onTouchEnd={e => e.stopPropagation()}
                        onMouseDown={e => e.stopPropagation()}
                        onMouseMove={e => e.stopPropagation()}
                        onMouseUp={e => e.stopPropagation()}
                        value={book.fullOutline || ''}
                        onChange={e => updateBook({ fullOutline: e.target.value })}
                        placeholder="输入前文提要内容..."
                      />

                      {book.fullOutlineAuthorStatement && (
                        <div className="bg-amber-50/50 border border-amber-200/60 rounded-2xl p-4 flex gap-3 text-xs text-amber-850 leading-relaxed shadow-sm">
                          <Pin className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-extrabold text-amber-900">前文提要作者约束声明：</span>
                            {book.fullOutlineAuthorStatement}
                          </div>
                        </div>
                      )}

                      {/* AI 大纲助理编辑区 */}
                      <div className="bg-indigo-50/50 rounded-2xl border border-indigo-100 p-5 mt-4 space-y-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div className="p-1 px-2 bg-indigo-100 rounded-lg text-[10px] text-indigo-700 font-extrabold tracking-wider uppercase">
                              AI 提要助理
                            </div>
                            <h4 className="text-xs font-bold text-gray-800">
                              AI 写作助手提要编辑面板
                            </h4>
                          </div>
                          {isOutlineAiLoading && (
                            <span className="flex items-center gap-1.5 text-xs text-indigo-600 font-bold animate-pulse">
                              <RefreshCw className="w-3 h-3 animate-spin" />
                              AI 正在重构大纲中...
                            </span>
                          )}
                        </div>

                        {/* Optional Instruction */}
                        <div>
                          <input
                            type="text"
                            value={outlineAiInstruction}
                            onChange={(e) => setOutlineAiInstruction(e.target.value)}
                            placeholder="💡 可选：在这里输入对大纲的额外要求，如“多强调林凡心境变迁”、“加入古墓伏笔”（非必填）..."
                            className="w-full px-4 py-2.5 bg-white border border-gray-200 focus:border-indigo-500 rounded-xl text-xs outline-none shadow-sm transition-all text-gray-800 placeholder-gray-400"
                            disabled={isOutlineAiLoading}
                          />
                        </div>

                        <div className="flex flex-wrap gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleEditFullOutline('optimize')}
                            disabled={isOutlineAiLoading}
                            className="flex-1 min-w-[125px] flex items-center justify-center gap-1.5 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 text-white disabled:cursor-not-allowed rounded-xl text-xs font-bold shadow-md shadow-indigo-100 transition-all active:scale-[0.98]"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            AI 智能优化并润色
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditFullOutline('expand')}
                            disabled={isOutlineAiLoading}
                            className="flex-1 min-w-[125px] flex items-center justify-center gap-1.5 px-4 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:bg-sky-300 text-white disabled:cursor-not-allowed rounded-xl text-xs font-bold shadow-md shadow-sky-100 transition-all active:scale-[0.98]"
                          >
                            <PlusCircle className="w-3.5 h-3.5" />
                            AI 情节续写扩充
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditFullOutline('sync')}
                            disabled={isOutlineAiLoading}
                            className="flex-1 min-w-[155px] flex items-center justify-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white disabled:cursor-not-allowed rounded-xl text-xs font-bold shadow-md shadow-emerald-100 transition-all active:scale-[0.98]"
                          >
                            <RefreshCw className={cn("w-3.5 h-3.5", isOutlineAiLoading && "animate-spin")} />
                            AI 自动对齐正文进度
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : constitutionSubTab === 'settings_cards' ? (
                    <div className="space-y-6">
                      {renderSyncChapterConfig()}
                      <div className="flex justify-between items-center bg-gray-50 p-4 rounded-2xl border border-gray-150">
                        <div>
                          <h3 className="text-lg font-bold flex items-center gap-2 text-gray-800">
                            <Activity className="w-5 h-5 text-indigo-600" />
                            细化设定卡片
                          </h3>
                          <p className="text-xs text-rose-500 font-extrabold mt-1">
                            🚨 极重要原则：此设定列表卡片内不能包含任何违背「最核心宪章」的内容！
                          </p>
                        </div>
                        <button 
                          onClick={() => {
                            const newCard: SettingCard = { id: 'sc_' + Date.now(), title: '新增加的具体设定', description: '' };
                            updateBook({ settingsCards: [...(book.settingsCards || []), newCard] });
                          }}
                          className="flex items-center gap-1.5 px-4.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" /> 添加设定卡片
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {(book.settingsCards || []).map((card, idx) => (
                          <div key={card.id} className="bg-white p-4 rounded-2xl border border-gray-150 shadow-sm hover:shadow-md transition-shadow relative">
                            <button 
                              onClick={() => {
                                const updated = (book.settingsCards || []).filter((_, i) => i !== idx);
                                updateBook({ settingsCards: updated });
                              }}
                              className="absolute top-3 right-3 p-1.5 text-gray-300 hover:text-rose-500 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                            <input 
                              className="w-[85%] font-bold text-gray-800 border-none bg-transparent mb-2 focus:ring-0 text-sm focus:bg-slate-50 rounded px-1"
                              value={card.title}
                              placeholder="具体设定卡片标题"
                              onChange={e => {
                                const updated = [...(book.settingsCards || [])];
                                updated[idx].title = e.target.value;
                                updateBook({ settingsCards: updated });
                              }}
                            />
                            <textarea 
                              className="w-full h-28 bg-gray-50 hover:bg-gray-100/50 focus:bg-white border hover:border-gray-200 rounded-xl p-3 text-xs focus:ring-2 focus:ring-indigo-100 resize-none transition-all outline-none leading-relaxed"
                              placeholder="详细描述该细分设定细节（如：力量换算、势力势力、特色宗门、地图细节）..."
                              value={card.description}
                              onChange={e => {
                                const updated = [...(book.settingsCards || [])];
                                updated[idx].description = e.target.value;
                                updateBook({ settingsCards: updated });
                              }}
                            />
                          </div>
                        ))}
                        {(book.settingsCards || []).length === 0 && (
                          <div className="col-span-2 text-center py-16 bg-white rounded-2xl border border-dashed border-gray-200 text-gray-400 text-sm">
                            目前没有设定卡片。点击右上角可以新建，用来记录特定势力或流派设定状态。
                          </div>
                        )}
                      </div>
                    </div>
                  ) : constitutionSubTab === 'characters' ? (
                    <div className="space-y-6">
                      {renderSyncChapterConfig()}
                      <div className="flex justify-between items-center">
                        <h3 className="text-lg font-bold flex items-center gap-2 text-gray-800">
                          <Users className="w-5 h-5 text-indigo-600" />
                          人设卡片列表
                        </h3>
                        <button 
                          onClick={() => {
                            const newChar: Character = { id: 'char_' + Date.now(), name: '新角色', description: '' };
                            updateBook({ characters: [...(book.characters || []), newChar] });
                          }}
                          className="flex items-center gap-1.5 px-4.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md"
                        >
                          <Plus className="w-3.5 h-3.5" /> 添加人设
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {(book.characters || []).map((char, idx) => (
                          <div key={char.id} className="bg-white p-4 rounded-2xl border border-gray-150 shadow-sm relative group">
                            <button 
                              onClick={() => {
                                const updated = book.characters.filter((_, i) => i !== idx);
                                updateBook({ characters: updated });
                              }}
                              className="absolute top-3 right-3 p-1.5 text-gray-300 hover:text-rose-500 transition-colors z-10"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                            <div className="flex justify-between items-center mb-1 mr-6">
                              <input 
                                className="font-bold text-gray-800 border-none bg-transparent focus:ring-0 text-sm focus:bg-slate-50 rounded px-1 w-[55%]"
                                value={char.name}
                                placeholder="角色姓名"
                                onChange={e => {
                                  const updated = [...book.characters];
                                  updated[idx].name = e.target.value;
                                  updateBook({ characters: updated });
                                }}
                              />
                              <button
                                onClick={() => triggerAuthorStatementLongPress('character', char.id, char.name)}
                                className={`flex items-center gap-0.5 px-2 py-0.5 rounded text-[10px] font-bold border transition-all ${
                                  char.authorStatement
                                    ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100 shadow-sm'
                                    : 'bg-slate-50 text-gray-400 border-gray-100 hover:text-gray-600 hover:bg-slate-100'
                                }`}
                                title="长按此文本框呼出作者声明修改器"
                              >
                                <Pin className="w-3 h-3" />
                                {char.authorStatement ? '已设作者声明' : '加设声明'}
                              </button>
                            </div>

                            <textarea 
                              {...getAuthorStatementLongPressProps('character', char.id, char.name)}
                              className="w-full h-28 bg-gray-50 border-none rounded-xl p-3 text-xs focus:ring-2 focus:ring-indigo-100 resize-none leading-relaxed transition-all hover:bg-gray-100/50"
                              placeholder="详细描述角色性格特点、金手指、修行功法、身世、动机等... (💡 长按或右键此框亦可编辑对应的作者声明)"
                              value={char.description}
                              onChange={e => {
                                const updated = [...book.characters];
                                updated[idx].description = e.target.value;
                                updateBook({ characters: updated });
                              }}
                              title="长按可修改对应的作者声明，AI 只能看不能改"
                            />

                            {char.authorStatement && (
                              <div className="mt-2 p-2 bg-amber-50/65 rounded-lg text-[10px] text-amber-800 leading-normal flex items-start gap-1 border border-amber-120 hover:border-amber-200 transition-all">
                                <Pin className="w-3 h-3 text-amber-605 shrink-0 mt-0.5 animate-pulse" />
                                <div className="flex-1 truncate" title={char.authorStatement}>
                                  <span className="font-extrabold">作者绝对声明:</span> {char.authorStatement}
                                </div>
                                <button
                                  onClick={() => triggerAuthorStatementLongPress('character', char.id, char.name)}
                                  className="text-indigo-600 hover:text-indigo-800 font-extrabold shrink-0"
                                >
                                  修改
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : constitutionSubTab === 'items' ? (
                    <div className="space-y-6">
                      {renderSyncChapterConfig()}
                      <div className="flex justify-between items-center bg-gray-50 p-4 rounded-2xl border border-gray-100">
                        <div>
                          <h3 className="text-lg font-bold flex items-center gap-2 text-gray-800">
                            <Briefcase className="w-5 h-5 text-indigo-600" />
                            物品/法宝图鉴卡
                          </h3>
                          <p className="text-xs text-gray-400 mt-1">保存和追踪小说正文中登场、获得的重要法宝仙物并由 AI 动态感知演进。</p>
                        </div>
                        <button 
                          onClick={() => {
                            const newItem: BookItem = { id: 'it_' + Date.now(), name: '新物品', description: '' };
                            updateBook({ items: [...(book.items || []), newItem] });
                          }}
                          className="flex items-center gap-1.5 px-4.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" /> 添加物品法宝
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {(book.items || []).map((item, idx) => (
                          <div key={item.id} className="bg-white p-4 rounded-2xl border border-gray-150 shadow-sm hover:shadow-md transition-shadow relative group">
                            <button 
                              onClick={() => {
                                const updated = (book.items || []).filter((_, i) => i !== idx);
                                updateBook({ items: updated });
                              }}
                              className="absolute top-3 right-3 p-1.5 text-gray-300 hover:text-rose-500 transition-colors z-10"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                            <div className="flex justify-between items-center mb-1 mr-6">
                              <input 
                                className="font-extrabold text-gray-800 border-none bg-transparent focus:ring-0 text-sm focus:bg-slate-50 rounded px-1 w-[55%]"
                                value={item.name}
                                placeholder="物品名称"
                                onChange={e => {
                                  const updated = [...(book.items || [])];
                                  updated[idx].name = e.target.value;
                                  updateBook({ items: updated });
                                }}
                              />
                              <button
                                onClick={() => triggerAuthorStatementLongPress('item', item.id, item.name)}
                                className={`flex items-center gap-0.5 px-2 py-0.5 rounded text-[10px] font-bold border transition-all ${
                                  item.authorStatement
                                    ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100 shadow-sm'
                                    : 'bg-slate-50 text-gray-400 border-gray-100 hover:text-gray-600 hover:bg-slate-100'
                                }`}
                                title="长按此文本框呼出作者声明修改器"
                              >
                                <Pin className="w-3 h-3" />
                                {item.authorStatement ? '已设作者声明' : '加设声明'}
                              </button>
                            </div>

                            <textarea 
                              {...getAuthorStatementLongPressProps('item', item.id, item.name)}
                              className="w-full h-28 bg-gray-50 border-none rounded-xl p-3 text-xs focus:ring-2 focus:ring-indigo-100 resize-none leading-relaxed text-gray-700 transition-all hover:bg-gray-100/50"
                              placeholder="详述物品特征、品级、具体能力及在本章中所起作用... (💡 长按或右键此框亦可编辑对应的作者声明)"
                              value={item.description}
                              onChange={e => {
                                const updated = [...(book.items || [])];
                                updated[idx].description = e.target.value;
                                updateBook({ items: updated });
                              }}
                              title="长按可修改对应的作者声明，AI 只能看不能改"
                            />

                            {item.authorStatement && (
                              <div className="mt-2 p-2 bg-amber-50/65 rounded-lg text-[10px] text-amber-800 leading-normal flex items-start gap-1 border border-amber-120 hover:border-amber-200 transition-all">
                                <Pin className="w-3 h-3 text-amber-605 shrink-0 mt-0.5 animate-pulse" />
                                <div className="flex-1 truncate" title={item.authorStatement}>
                                  <span className="font-extrabold">作者绝对声明:</span> {item.authorStatement}
                                </div>
                                <button
                                  onClick={() => triggerAuthorStatementLongPress('item', item.id, item.name)}
                                  className="text-indigo-600 hover:text-indigo-805 font-extrabold shrink-0"
                                >
                                  修改
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                        {(book.items || []).length === 0 && (
                          <div className="col-span-2 text-center py-16 bg-white rounded-2xl border border-dashed border-gray-200 text-gray-400 text-sm">
                            目前还没有登记物品法宝。点击右上角即可开始记录。
                          </div>
                        )}
                      </div>
                    </div>
                  ) : constitutionSubTab === 'plot' ? (
                    // Plot logic subtab
                    <div className="space-y-6">
                      {renderSyncChapterConfig()}
                      <div className="bg-white p-5 rounded-3xl border border-gray-150 shadow-sm space-y-3">
                        <div className="flex items-center justify-between border-b pb-2">
                           <h3 className="text-base font-black text-gray-800 flex items-center gap-2">
                            <Crown className="w-5 h-5 text-indigo-600 animate-pulse" />
                            核心唯一主线剧情
                          </h3>
                          <span className="text-[10px] text-gray-400 font-bold bg-gray-50 px-2 py-0.5 rounded border">
                            全局唯一 • 随正文创作自动迭代
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 leading-relaxed">主线有且仅能有一个，它负责记录长主线走向和大方向，每次撰写、润色新篇章后，其内容都会被 AI 自动调整并向后推进。</p>
                        <textarea
                          className="w-full h-36 bg-gray-50 focus:bg-white border hover:border-gray-200 rounded-xl p-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none resize-none transition-all leading-relaxed font-semibold text-gray-700"
                          value={book.mainPlot || ''}
                          onChange={e => updateBook({ mainPlot: e.target.value })}
                          placeholder="当前的小说推进核心主干主情节大走向..."
                        />
                      </div>

                      <div className="space-y-4">
                        <div className="flex justify-between items-center">
                          <div>
                            <h3 className="text-lg font-bold flex items-center gap-2 text-gray-800">
                              <Zap className="w-5 h-5 text-indigo-600" />
                              精彩支线卡片
                            </h3>
                            <p className="text-xs text-gray-400 mt-0.5">记录可以多线推进的冲突卡片，支线情节也会随文章演进而动态变迁。</p>
                          </div>
                          <button 
                            onClick={() => {
                              const newSub: SubPlot = { id: 'sub_' + Date.now(), title: '新分支冲突情节线', description: '' };
                              updateBook({ subPlots: [...(book.subPlots || []), newSub] });
                            }}
                            className="flex items-center gap-1.5 px-4.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md"
                          >
                            <Plus className="w-3.5 h-3.5" /> 增加支线
                          </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {(book.subPlots || []).map((sub, idx) => (
                            <div key={sub.id} className="bg-white p-4 rounded-2xl border border-gray-150 shadow-sm relative">
                              <button 
                                onClick={() => {
                                  const updated = (book.subPlots || []).filter((_, i) => i !== idx);
                                  updateBook({ subPlots: updated });
                                }}
                                className="absolute top-3 right-3 p-1.5 text-gray-300 hover:text-rose-500 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                              <input 
                                className="w-[85%] font-bold text-gray-800 border-none bg-transparent mb-2 focus:ring-0 text-sm focus:bg-slate-50 rounded px-1"
                                value={sub.title}
                                placeholder="支线大纲标题"
                                onChange={e => {
                                  const updated = [...(book.subPlots || [])];
                                  updated[idx].title = e.target.value;
                                  updateBook({ subPlots: updated });
                                }}
                              />
                              <textarea 
                                className="w-full h-28 bg-gray-50 border-none rounded-xl p-3 text-xs focus:ring-2 focus:ring-indigo-100 resize-none leading-relaxed"
                                placeholder="详细描绘支线来龙去脉、特定红颜/对手支线发展，也可能被生成正文时由 AI 主动维护..."
                                value={sub.description}
                                onChange={e => {
                                  const updated = [...(book.subPlots || [])];
                                  updated[idx].description = e.target.value;
                                  updateBook({ subPlots: updated });
                                }}
                              />
                            </div>
                          ))}
                          {(book.subPlots || []).length === 0 && (
                            <div className="col-span-2 text-center py-16 bg-white rounded-2xl border border-dashed border-gray-200 text-gray-400 text-sm">
                              目前还没有支线任务规划。点击右上角新建。
                            </div>
                          )}
                        </div>
                      </div>

                      {/* 前文摘要 (Previous Story Summary) */}
                      <div className="bg-white p-5 rounded-3xl border border-gray-150 shadow-sm space-y-3 mt-6">
                        <div className="flex items-center justify-between border-b pb-2">
                           <h3 className="text-base font-black text-gray-800 flex items-center gap-2">
                            <History className="w-5 h-5 text-indigo-600 animate-pulse" />
                            前文摘要 (关键剧情摘要)
                          </h3>
                          <span className="text-[10px] text-gray-400 font-bold bg-gray-50 px-2 py-0.5 rounded border">
                            前文关键回忆点 • 防止人物或设定遗忘
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 leading-relaxed">用于存放已写章节的重要剧情、高潮发展、已登场的关键线索和伏笔简短摘要。模型在撰写大纲与正文时，会据此获取前面的剧情背景，保持内容前后一致，防止剧情崩坏或遗忘前文细节。</p>
                        <textarea
                          className="w-full h-36 bg-gray-50 focus:bg-white border hover:border-gray-200 rounded-xl p-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none resize-none transition-all leading-relaxed font-semibold text-gray-700 select-text"
                          style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
                          onTouchStart={e => e.stopPropagation()}
                          onTouchMove={e => e.stopPropagation()}
                          onTouchEnd={e => e.stopPropagation()}
                          onMouseDown={e => e.stopPropagation()}
                          onMouseMove={e => e.stopPropagation()}
                          onMouseUp={e => e.stopPropagation()}
                          value={book.previousStorySummary || ''}
                          onChange={e => updateBook({ previousStorySummary: e.target.value })}
                          placeholder="请在这里写下此前已完成章节的剧情核心细节与线索摘要，避免写作时遗忘..."
                        />
                      </div>
                    </div>
                  ) : constitutionSubTab === 'writing_rules' ? (
                    // Writing rules subtab
                    <div className="space-y-8">
                      {renderSyncChapterConfig()}
                      {/* Export rules panel */}
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-3xl border border-gray-150 shadow-sm">
                        <div className="space-y-1">
                          <h4 className="text-sm font-bold text-gray-800 flex items-center gap-1.5">
                            <FileText className="w-4 h-4 text-emerald-600" />
                            撰写规则导出归档
                          </h4>
                          <p className="text-xs text-gray-400">一键导出当前书籍的所有大纲撰写规则与正文撰写规则为 TXT 纯文本，不包含小说正文及宪章其他数据。</p>
                        </div>
                        <button
                          onClick={handleExportWritingRulesOnly}
                          className="flex items-center gap-1.5 px-4.5 py-2.5 bg-emerald-600 hover:bg-emerald-750 text-white rounded-xl text-xs font-bold shadow-sm hover:shadow transition-all cursor-pointer select-none grow-0 shrink-0 border border-emerald-500 hover:bg-emerald-700"
                        >
                          <Download className="w-3.5 h-3.5" />
                          单独导出撰写规则 (TXT)
                        </button>
                      </div>

                      {/* Section 1: Outline Rules */}
                      <div className="space-y-4">
                        <div className="flex justify-between items-center bg-gray-50 p-4 rounded-2xl border border-gray-100 flex-wrap gap-3">
                          <div>
                            <h3 className="text-lg font-bold flex items-center gap-2 text-gray-800">
                              <Layout className="w-5 h-5 text-indigo-600" />
                              大纲撰写规则板块
                            </h3>
                            <p className="text-xs text-gray-400 mt-1">
                              💡 适用于AI在特定章节区间生成/推荐大纲时使用的前置引导指令。
                            </p>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              id="btn-ai-extract-outline-rules-header"
                              onClick={() => handleOpenExtractOutlineRulesModal()}
                              className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 rounded-xl text-xs font-extrabold transition-all shadow-sm shrink-0 cursor-pointer active:scale-95"
                              title="基于全部已有大白话章纲逐章解构，生成能够指导同类风格大白话章纲的大纲撰写规则与指导"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                              <span>AI解构大白话章纲规则</span>
                            </button>
                            <button 
                              onClick={() => {
                                const newRule: WritingRule = {
                                  id: 'wr_out_' + Date.now(),
                                  type: 'outline',
                                  startChapter: 1,
                                  endChapter: 10,
                                  rule: ''
                                };
                                updateBook({ writingRules: [...(book.writingRules || []), newRule] });
                              }}
                              className="flex items-center gap-1.5 px-4.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shrink-0 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> 添加大纲规则
                            </button>
                          </div>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {(book.writingRules || []).filter(r => r.type === 'outline').map((rule) => (
                            <div 
                              key={rule.id} 
                              className={cn(
                                "p-4 rounded-2xl border shadow-sm relative flex flex-col justify-between transition-all duration-300",
                                rule.locked 
                                  ? "bg-amber-50/5 border-amber-250/70 shadow-amber-50/20" 
                                  : "bg-white border-gray-150 hover:border-gray-250"
                              )}
                            >
                              <div className="flex items-center justify-between border-b border-gray-100 pb-2 mb-3">
                                <button
                                  onClick={() => {
                                    const updated = (book.writingRules || []).map(r => r.id === rule.id ? { ...r, isUniversal: !r.isUniversal } : r);
                                    updateBook({ writingRules: updated });
                                  }}
                                  className={cn(
                                    "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer",
                                    rule.isUniversal 
                                      ? "bg-indigo-50 border-indigo-200 text-indigo-600 shadow-sm"
                                      : "bg-gray-50 border-gray-200/60 text-gray-400 hover:bg-gray-100/50 hover:text-gray-500"
                                  )}
                                  title="切换是否作为不受章节限制的通用规则"
                                >
                                  <Globe className="w-3 h-3" />
                                  <span>{rule.isUniversal ? "通用大纲规则" : "标记为通用"}</span>
                                </button>
                                
                                <div className="flex items-center gap-1">
                                  <button
                                    onClick={() => {
                                      const updated = (book.writingRules || []).map(r => r.id === rule.id ? { ...r, locked: !r.locked } : r);
                                      updateBook({ writingRules: updated });
                                    }}
                                    className={cn(
                                      "p-1 rounded-lg border transition-all cursor-pointer flex items-center justify-center",
                                      rule.locked 
                                        ? "text-amber-600 border-amber-200 bg-amber-50" 
                                        : "text-gray-300 hover:text-gray-500 border-transparent hover:bg-gray-50"
                                    )}
                                    title={rule.locked ? "已锁定撰写规则（AI助手不能修改/删除，再次点击解锁）" : "未锁定撰写规则（AI助手可以修改/删除，点击上锁）"}
                                  >
                                    {rule.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                                  </button>

                                  <button 
                                    onClick={() => {
                                      const updated = (book.writingRules || []).filter(r => r.id !== rule.id);
                                      updateBook({ writingRules: updated });
                                    }}
                                    className="p-1 text-gray-300 hover:text-rose-500 hover:bg-rose-50 border border-transparent hover:border-rose-100 rounded-lg transition-all cursor-pointer"
                                    title="删除该规则"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              
                              {!rule.isUniversal && (
                                <div className="flex items-center gap-1.5 mb-3 text-[10px] font-bold text-gray-500">
                                  <span>适用于自第</span>
                                  <input 
                                    type="number" 
                                    min="1"
                                    className="w-10 px-1 text-center bg-slate-50 hover:bg-slate-100 border border-gray-150 rounded py-0.5 font-extrabold focus:ring-1 focus:ring-indigo-500 focus:bg-white text-xs outline-none"
                                    value={rule.startChapter}
                                    onChange={e => {
                                      const val = Math.max(1, parseInt(e.target.value) || 1);
                                      const updated = (book.writingRules || []).map(r => r.id === rule.id ? { ...r, startChapter: val } : r);
                                      updateBook({ writingRules: updated });
                                    }}
                                  />
                                  <span>至第</span>
                                  <input 
                                    type="number" 
                                    min="1"
                                    className="w-10 px-1 text-center bg-slate-50 hover:bg-slate-100 border border-gray-150 rounded py-0.5 font-extrabold focus:ring-1 focus:ring-indigo-500 focus:bg-white text-xs outline-none"
                                    value={rule.endChapter}
                                    onChange={e => {
                                      const val = Math.max(1, parseInt(e.target.value) || 1);
                                      const updated = (book.writingRules || []).map(r => r.id === rule.id ? { ...r, endChapter: val } : r);
                                      updateBook({ writingRules: updated });
                                    }}
                                  />
                                  <span>章的大纲限制</span>
                                </div>
                              )}
                              
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between px-0.5 gap-2 flex-wrap">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] font-bold text-gray-400">
                                      章纲撰写规则文本
                                    </span>
                                    {/* 可编辑已迭代章节数 UI */}
                                    <div 
                                      className="flex items-center gap-1 bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition-colors" 
                                      title="已解构迭代章节数（模型解构时自动更新递增，亦可手动编辑设定断点）"
                                    >
                                      <span className="text-gray-400">已迭代至第</span>
                                      <input 
                                        type="number" 
                                        min="0"
                                        className="w-9 text-center bg-white border border-gray-250 rounded px-0.5 py-0 font-mono font-black text-indigo-700 outline-none focus:ring-1 focus:ring-indigo-400 text-[10.5px]"
                                        value={rule.iteratedChapterCount ?? 0}
                                        onChange={e => {
                                          const val = Math.max(0, parseInt(e.target.value) || 0);
                                          const updated = (book.writingRules || []).map(r => r.id === rule.id ? { ...r, iteratedChapterCount: val } : r);
                                          updateBook({ writingRules: updated });
                                        }}
                                      />
                                      <span className="text-gray-400">章</span>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    id={`btn-ai-extract-rule-${rule.id}`}
                                    onClick={() => handleOpenExtractOutlineRulesModal(rule.id)}
                                    className="text-[10.5px] font-extrabold text-indigo-750 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-250/80 px-2 py-0.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 shadow-2xs active:scale-95 shrink-0"
                                    title="基于现有大白话章纲，逐章解构并生成同类风格的大纲撰写规则与指导"
                                  >
                                    <Sparkles className="w-3 h-3 text-indigo-600" />
                                    <span>AI生成规则</span>
                                  </button>
                                </div>

                                <textarea 
                                  className="w-full h-28 bg-gray-50 hover:bg-gray-100/50 focus:bg-white border hover:border-gray-200 rounded-xl p-3 text-xs focus:ring-2 focus:ring-indigo-100 resize-none transition-all outline-none leading-relaxed text-gray-700"
                                  placeholder="输入大纲撰写规则，或点击上方「AI生成规则」，模型将基于目前大白话章纲逐章解构同类风格的撰写指导..."
                                  value={rule.rule}
                                  onChange={e => {
                                    const updated = (book.writingRules || []).map(r => r.id === rule.id ? { ...r, rule: e.target.value } : r);
                                    updateBook({ writingRules: updated });
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                          {(book.writingRules || []).filter(r => r.type === 'outline').length === 0 && (
                            <div className="col-span-2 text-center py-10 bg-white rounded-2xl border border-dashed border-gray-200 text-gray-400 text-xs flex flex-col items-center justify-center gap-3">
                              <p>目前没有大纲撰写规则。可以手动新建，或点击下方按钮让 AI 基于已有的大白话章纲自动逐章解构生成规则。</p>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleOpenExtractOutlineRulesModal()}
                                  className="flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer active:scale-95"
                                >
                                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                                  AI解构大白话章纲规则
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const newRule: WritingRule = {
                                      id: 'wr_out_' + Date.now(),
                                      type: 'outline',
                                      startChapter: 1,
                                      endChapter: 10,
                                      rule: ''
                                    };
                                    updateBook({ writingRules: [...(book.writingRules || []), newRule] });
                                  }}
                                  className="flex items-center gap-1.5 px-3.5 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  手动添加规则
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Section 2: Body Rules */}
                      <div className="space-y-4">
                        <div className="flex justify-between items-center bg-gray-50 p-4 rounded-2xl border border-gray-100">
                          <div>
                            <h3 className="text-lg font-bold flex items-center gap-2 text-gray-800">
                              <FileText className="w-5 h-5 text-indigo-600" />
                              正文撰写规则板块
                            </h3>
                            <p className="text-xs text-gray-400 mt-1">
                              💡 适用于AI在特定章节区间生成/润色正文时使用的核心前置控制指令。
                            </p>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              id="btn-ai-extract-body-rules-header"
                              onClick={() => handleOpenExtractBodyRulesModal()}
                              className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 rounded-xl text-xs font-extrabold transition-all shadow-sm shrink-0 cursor-pointer active:scale-95"
                              title="基于已有章节正文逐章解构，生成能够指导同类文风与情绪节奏的正文撰写规则与指导"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                              <span>AI解构正文规则</span>
                            </button>
                            <button 
                              onClick={() => {
                                const newRule: WritingRule = {
                                  id: 'wr_body_' + Date.now(),
                                  type: 'body',
                                  startChapter: 1,
                                  endChapter: 10,
                                  rule: ''
                                };
                                updateBook({ writingRules: [...(book.writingRules || []), newRule] });
                              }}
                              className="flex items-center gap-1.5 px-4.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shrink-0 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> 添加正文规则
                            </button>
                          </div>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {(book.writingRules || []).filter(r => r.type === 'body').map((rule) => (
                            <div 
                              key={rule.id} 
                              className={cn(
                                "p-4 rounded-2xl border shadow-sm relative flex flex-col justify-between transition-all duration-300",
                                rule.locked 
                                  ? "bg-amber-50/5 border-amber-250/70 shadow-amber-50/20" 
                                  : "bg-white border-gray-150 hover:border-gray-250"
                              )}
                            >
                              <div className="flex items-center justify-between border-b border-gray-100 pb-2 mb-3">
                                <button
                                  onClick={() => {
                                    const updated = (book.writingRules || []).map(r => r.id === rule.id ? { ...r, isUniversal: !r.isUniversal } : r);
                                    updateBook({ writingRules: updated });
                                  }}
                                  className={cn(
                                    "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer",
                                    rule.isUniversal 
                                      ? "bg-indigo-50 border-indigo-200 text-indigo-600 shadow-sm"
                                      : "bg-gray-50 border-gray-200/60 text-gray-400 hover:bg-gray-100/50 hover:text-gray-500"
                                  )}
                                  title="切换是否作为不受章节限制的通用规则"
                                >
                                  <Globe className="w-3 h-3" />
                                  <span>{rule.isUniversal ? "通用正文规则" : "标记为通用"}</span>
                                </button>
                                
                                <div className="flex items-center gap-1">
                                  <button
                                    onClick={() => {
                                      const updated = (book.writingRules || []).map(r => r.id === rule.id ? { ...r, locked: !r.locked } : r);
                                      updateBook({ writingRules: updated });
                                    }}
                                    className={cn(
                                      "p-1 rounded-lg border transition-all cursor-pointer flex items-center justify-center",
                                      rule.locked 
                                        ? "text-amber-600 border-amber-200 bg-amber-50" 
                                        : "text-gray-300 hover:text-gray-500 border-transparent hover:bg-gray-50"
                                    )}
                                    title={rule.locked ? "已锁定撰写规则（AI助手不能修改/删除，再次点击解锁）" : "未锁定撰写规则（AI助手可以修改/删除，点击上锁）"}
                                  >
                                    {rule.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                                  </button>

                                  <button 
                                    onClick={() => {
                                      const updated = (book.writingRules || []).filter(r => r.id !== rule.id);
                                      updateBook({ writingRules: updated });
                                    }}
                                    className="p-1 text-gray-300 hover:text-rose-500 hover:bg-rose-50 border border-transparent hover:border-rose-100 rounded-lg transition-all cursor-pointer"
                                    title="删除该规则"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              
                              {!rule.isUniversal && (
                                <div className="flex items-center gap-1.5 mb-3 text-[10px] font-bold text-gray-500">
                                  <span>适用于自第</span>
                                  <input 
                                    type="number" 
                                    min="1"
                                    className="w-10 px-1 text-center bg-slate-50 hover:bg-slate-100 border border-gray-150 rounded py-0.5 font-extrabold focus:ring-1 focus:ring-indigo-500 focus:bg-white text-xs outline-none"
                                    value={rule.startChapter}
                                    onChange={e => {
                                      const val = Math.max(1, parseInt(e.target.value) || 1);
                                      const updated = (book.writingRules || []).map(r => r.id === rule.id ? { ...r, startChapter: val } : r);
                                      updateBook({ writingRules: updated });
                                    }}
                                  />
                                  <span>至第</span>
                                  <input 
                                    type="number" 
                                    min="1"
                                    className="w-10 px-1 text-center bg-slate-50 hover:bg-slate-100 border border-gray-150 rounded py-0.5 font-extrabold focus:ring-1 focus:ring-indigo-500 focus:bg-white text-xs outline-none"
                                    value={rule.endChapter}
                                    onChange={e => {
                                      const val = Math.max(1, parseInt(e.target.value) || 1);
                                      const updated = (book.writingRules || []).map(r => r.id === rule.id ? { ...r, endChapter: val } : r);
                                      updateBook({ writingRules: updated });
                                    }}
                                  />
                                  <span>章的正文限制</span>
                                </div>
                              )}
                              
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between px-0.5 gap-2 flex-wrap">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] font-bold text-gray-400">
                                      正文撰写规则文本
                                    </span>
                                    {/* 可编辑已迭代章节数 UI */}
                                    <div 
                                      className="flex items-center gap-1 bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition-colors" 
                                      title="已解构迭代章节数（模型解构时自动更新递增，亦可手动编辑设定断点）"
                                    >
                                      <span className="text-gray-400">已迭代至第</span>
                                      <input 
                                        type="number" 
                                        min="0"
                                        className="w-9 text-center bg-white border border-gray-250 rounded px-0.5 py-0 font-mono font-black text-indigo-700 outline-none focus:ring-1 focus:ring-indigo-400 text-[10.5px]"
                                        value={rule.iteratedChapterCount ?? 0}
                                        onChange={e => {
                                          const val = Math.max(0, parseInt(e.target.value) || 0);
                                          const updated = (book.writingRules || []).map(r => r.id === rule.id ? { ...r, iteratedChapterCount: val } : r);
                                          updateBook({ writingRules: updated });
                                        }}
                                      />
                                      <span className="text-gray-400">章</span>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    id={`btn-ai-extract-body-rule-${rule.id}`}
                                    onClick={() => handleOpenExtractBodyRulesModal(rule.id)}
                                    className="text-[10.5px] font-extrabold text-indigo-750 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-250/80 px-2 py-0.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 shadow-2xs active:scale-95 shrink-0"
                                    title="基于现有章节正文，逐章解构并生成同类文风与情绪节奏的正文撰写规则与指导"
                                  >
                                    <Sparkles className="w-3 h-3 text-indigo-600" />
                                    <span>AI生成规则</span>
                                  </button>
                                </div>

                                <textarea 
                                  className="w-full h-28 bg-gray-50 hover:bg-gray-100/50 focus:bg-white border hover:border-gray-200 rounded-xl p-3 text-xs focus:ring-2 focus:ring-indigo-100 resize-none transition-all outline-none leading-relaxed text-gray-700"
                                  placeholder="输入正文撰写规则，或点击上方「AI生成规则」，模型将基于目前章节正文逐章解构同类文风与展开指导..."
                                  value={rule.rule}
                                  onChange={e => {
                                    const updated = (book.writingRules || []).map(r => r.id === rule.id ? { ...r, rule: e.target.value } : r);
                                    updateBook({ writingRules: updated });
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                          {(book.writingRules || []).filter(r => r.type === 'body').length === 0 && (
                            <div className="col-span-2 text-center py-10 bg-white rounded-2xl border border-dashed border-gray-200 text-gray-400 text-xs flex flex-col items-center justify-center gap-3">
                              <p>目前没有正文撰写规则。可以手动新建，或点击下方按钮让 AI 基于已有章节正文自动逐章解构生成规则。</p>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleOpenExtractBodyRulesModal()}
                                  className="flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer active:scale-95"
                                >
                                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                                  AI解构正文撰写规则
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const newRule: WritingRule = {
                                      id: 'wr_body_' + Date.now(),
                                      type: 'body',
                                      startChapter: 1,
                                      endChapter: 10,
                                      rule: ''
                                    };
                                    updateBook({ writingRules: [...(book.writingRules || []), newRule] });
                                  }}
                                  className="flex items-center gap-1.5 px-3.5 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  手动添加规则
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : constitutionSubTab === 'style_anchor' ? (
                    // Style anchor subtab
                    <div className="space-y-6">
                      <div className="flex justify-between items-center bg-transparent">
                        <h3 className="text-lg font-bold flex items-center gap-2 text-gray-800">
                          <Anchor className="w-5 h-5 text-indigo-600 animate-pulse" />
                          风格固定与文风描点
                        </h3>
                        <span className="text-[10px] text-gray-400 font-bold bg-gray-50 px-2 py-0.5 rounded border">
                          文风对齐 • 智能模仿范本文笔
                        </span>
                      </div>

                      <p className="text-sm text-gray-500 leading-relaxed">
                        在此提供本书的典型前三章或精彩文段片段（可以贴入示范性的精彩语句或已有篇章段落）。后续由大模型撰写新章节或润色现有内容时，AI 将高精度精确模仿和对齐本描点文段中的<strong>行文风格、语气细节、叙事节奏与句型张力</strong>，从而实现整书文风的高连贯性与质量落地。
                      </p>

                      <textarea
                        className="w-full h-[540px] p-6 bg-white border border-gray-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none resize-none shadow-sm text-sm leading-relaxed transition-all hover:shadow-md select-text font-semibold text-gray-700"
                        style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
                        onTouchStart={e => e.stopPropagation()}
                        onTouchMove={e => e.stopPropagation()}
                        onTouchEnd={e => e.stopPropagation()}
                        onMouseDown={e => e.stopPropagation()}
                        onMouseMove={e => e.stopPropagation()}
                        onMouseUp={e => e.stopPropagation()}
                        value={book.styleAnchor || ''}
                        onChange={e => updateBook({ styleAnchor: e.target.value })}
                        placeholder="在此贴入本书前三章或最满意的样板爽文正文..."
                      />

                      <div className="bg-amber-50/50 rounded-2xl border border-amber-100 p-4 leading-relaxed">
                        <p className="text-xs text-amber-700 font-bold flex items-center gap-1">
                          <span>💡</span> 温馨提示
                        </p>
                        <p className="text-xs text-amber-600/90 mt-1">
                          文风描点的内容非常宝贵，一般包含 800 至 2000 字代表性正文即可具有极高文笔拟真承袭效果。如需更换写作路线（如从热血流传统转到爆笑风格等），只需在此更改、重置对应样板文笔内容即可。
                        </p>
                      </div>
                    </div>
                  ) : constitutionSubTab === 'reader_persona' ? (
                    // Reader Persona (读者画像) subtab
                    <div className="space-y-6">
                      <div className="flex justify-between items-center bg-transparent">
                        <h3 className="text-lg font-bold flex items-center gap-2 text-gray-800">
                          <Users className="w-5 h-5 text-indigo-600 animate-pulse" />
                          读者画像
                        </h3>
                        <span className="text-[10px] text-gray-400 font-bold bg-gray-50 px-2 py-0.5 rounded border">
                          核心指导 • AI 大纲精细对齐
                        </span>
                      </div>

                      <p className="text-sm text-gray-500 leading-relaxed">
                        在此输入本文的目标读者画像与爽点设计逻辑。读者画像包含读者的阶级（他们目前过着怎样的生活）、目前生活中最大的渴望和需求、为什么看这本书、本书中应该包含哪些内容让读者感到爽、本书应该如何营造爽点，以及本书应该如何规划剧情发展等。这些描述将指导 AI 写出更好的大纲。
                      </p>

                      <textarea
                        className="w-full h-[540px] p-6 bg-white border border-gray-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none resize-none shadow-sm text-sm leading-relaxed transition-all hover:shadow-md select-text text-gray-700"
                        style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
                        onTouchStart={e => e.stopPropagation()}
                        onTouchMove={e => e.stopPropagation()}
                        onTouchEnd={e => e.stopPropagation()}
                        onMouseDown={e => e.stopPropagation()}
                        onMouseMove={e => e.stopPropagation()}
                        onMouseUp={e => e.stopPropagation()}
                        value={book.readerPersona || ''}
                        onChange={e => updateBook({ readerPersona: e.target.value })}
                        placeholder="在此贴入或写下本书的读者画像。建议包含：
1. 读者阶级（目前过的什么生活）：
例如：工作压力大、常感到憋屈的普通白领、工科学生或打工人。

2. 目前生活中最大的渴望 and 需求：
例如：渴望逆袭、翻身、获得世人尊重与丰厚物质回报，释放日常压抑的情绪。

3. 为什么看这本书：
例如：寻求快节奏的轻松解压、在虚幻世界里人前显圣、体验掌控一切的痛快和念念头通达。

4. 本书中应该包含哪些内容让读者感到爽：
例如：一不小心获得超神传承、神魔莫测的金手指、将曾看不起主角的对手踩在脚下的无声反击。

5. 本书应该如何营造爽点：
例如：欲扬先抑，前期把反派的张狂拉足、林凡的隐忍拉足，随后一招爆杀引起全场震撼。

6. 本书应该如何规划剧情发展：
例如：第1-3章惊天逆转；第4-10章门派考核高调打脸；第11-20章征战仙域核心天骄。"
                      />

                      <div className="bg-indigo-50/50 rounded-2xl border border-indigo-100 p-4 leading-relaxed">
                        <p className="text-xs text-indigo-700 font-bold flex items-center gap-1">
                          <span>💡</span> AI 大纲协同设计提示
                        </p>
                        <p className="text-xs text-indigo-600/90 mt-1">
                          AI 智能策划大纲时，会自动读取本读者画像设定。输入越精细，AI 在反派挑衅、实力进阶、高潮兑现方面的节奏调教就会越得心应手，写出的单章大纲更具商业张力！
                        </p>
                      </div>
                    </div>
                  ) : (
                    // Core Intention (本书立意) subtab
                    <div className="space-y-6">
                      <div className="flex justify-between items-center bg-transparent">
                        <h3 className="text-lg font-bold flex items-center gap-2 text-gray-800">
                          <Compass className="w-5 h-5 text-indigo-600 animate-pulse" />
                          本书立意
                        </h3>
                        <span className="text-[10px] text-gray-400 font-bold bg-gray-50 px-2 py-0.5 rounded border">
                          宏观方向 • 全局主旨
                        </span>
                      </div>

                      <p className="text-sm text-gray-500 leading-relaxed">
                        在此输入作者对于本书的期待与宏观方向的规划，从全局的角度概括本书的核心主旨。例如《蛊真人》的立意可简述为：一个底层小人物不择手段凭借谋略智慧一步步走上巅峰——中间经历无数剧情波折与人际纠葛，但主角所做的一切皆能提炼为这一句话。明确立意能够帮您与 AI 牢牢把握全书主旋律与核心方向。
                      </p>

                      <textarea
                        className="w-full h-[540px] p-6 bg-white border border-gray-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none resize-none shadow-sm text-sm leading-relaxed transition-all hover:shadow-md select-text text-gray-700 font-medium"
                        style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
                        onTouchStart={e => e.stopPropagation()}
                        onTouchMove={e => e.stopPropagation()}
                        onTouchEnd={e => e.stopPropagation()}
                        onMouseDown={e => e.stopPropagation()}
                        onMouseMove={e => e.stopPropagation()}
                        onMouseUp={e => e.stopPropagation()}
                        value={book.coreIntention || ''}
                        onChange={e => updateBook({ coreIntention: e.target.value })}
                        placeholder="在此输入本书立意与宏观方向规划。
例如：
一个小人物不择手段凭借谋略智慧一步步走上巅峰。
无论剧情如何延展、涉及多少配角势力，主角的一切抉择与行为动机都高度统一于这一核心追求，以此明确书籍创作的终极方向与主旨期待。"
                      />

                      <div className="bg-indigo-50/50 rounded-2xl border border-indigo-100 p-4 leading-relaxed">
                        <p className="text-xs text-indigo-700 font-bold flex items-center gap-1">
                          <span>💡</span> 本书立意与前文摘要联动
                        </p>
                        <p className="text-xs text-indigo-600/90 mt-1">
                          本书立意已自动纳入「前文摘要」的宪章内容块中。当 AI 创作大纲、生成正文或导出前文骨架文件时，将始终以本书立意为最高精神内核与方向指南，确保故事主干不偏离、不散架。
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'outline' && (
            <motion.div
              key="outline"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="flex-1 p-6 overflow-y-auto"
            >
              <div className="max-w-5xl mx-auto">
                {/* Header Row */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6 pb-4 border-b border-gray-150">
                  <div>
                    <h3 className="text-xl font-extrabold flex items-center gap-2 text-gray-800">
                      <Layout className="w-5 h-5 text-indigo-600" />
                      大纲策划面板
                    </h3>
                    <p className="text-xs text-gray-400 font-medium mt-1">
                      支持总纲（1620章）、大纲（540章）、卷纲（90章）、段纲（15章）、章纲与后续六维体系，点击横向维度按钮自由切换
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="text-center bg-indigo-50/50 border border-indigo-100/80 px-4 py-1.5 rounded-2xl flex flex-col items-center justify-center min-w-[100px]">
                      <span className="text-[10px] text-gray-400 font-bold leading-none mb-1">本书字数：</span>
                      <span className="text-sm font-black text-indigo-600 leading-none">{book.chapters.reduce((sum, ch) => sum + (ch.content ? ch.content.length : 0), 0)}</span>
                    </div>

                    <div className="text-center bg-emerald-50/50 border border-emerald-100/80 px-4 py-1.5 rounded-2xl flex flex-col items-center justify-center min-w-[100px]">
                      <span className="text-[10px] text-gray-400 font-bold leading-none mb-1">本日码字：</span>
                      <span className="text-sm font-black text-emerald-600 leading-none">{getTodayWrittenWords()}</span>
                    </div>
                  </div>
                </div>

                {/* 6 Horizontal Dimension Switching Buttons (总纲，大纲，卷纲，段纲，章纲，后续) */}
                <div className="bg-white p-1.5 rounded-2xl border border-gray-150 shadow-sm mb-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {[
                    { id: 'grand', label: '总纲', badge: `${(book.grandOutlines || []).length} 纲` },
                    { id: 'macro', label: '大纲', badge: `${(book.macroOutlines || []).length} 纲` },
                    { id: 'volume', label: '卷纲', badge: `${(book.volumes || []).length} 卷` },
                    { id: 'segment', label: '段纲', badge: `${(book.volumeSegments || []).length} 段` },
                    { id: 'chapter', label: '章纲', badge: `${(book.chapters || []).length} 章` },
                    { id: 'future', label: '后续', badge: `${(book.futureOutlines || []).length} 项` },
                  ].map((tab) => {
                    const isActive = outlineType === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setOutlineType(tab.id as any)}
                        className={cn(
                          "flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-bold text-sm transition-all cursor-pointer border select-none active:scale-[0.98]",
                          isActive 
                            ? "bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-100 font-black" 
                            : "bg-gray-50/90 hover:bg-gray-100 text-gray-600 border-gray-100 hover:border-gray-200"
                        )}
                      >
                        <span className="text-sm">{tab.label}</span>
                        <span className={cn(
                          "text-[10px] px-2 py-0.5 rounded-full font-bold transition-all",
                          isActive
                            ? "bg-white/20 text-white"
                            : "bg-gray-200/80 text-gray-500"
                        )}>
                          {tab.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Outline Content Area */}
                <div className="space-y-6">
                    {outlineType === 'grand' && (
                      <div className="space-y-4">
                        <div className="flex justify-between items-center bg-transparent">
                          <div>
                            <h4 className="text-lg font-bold text-gray-800 flex items-center gap-1.5">
                              <span className="text-indigo-600 font-sans">■</span> 总纲维度 (总纲)
                            </h4>
                            <p className="text-xs text-gray-400 font-semibold mt-0.5">
                              每3个大纲提炼为一个总纲，每总纲覆盖1620章（18卷卷纲），命名格式如：第1～1620章、第1621～3240章...
                            </p>
                          </div>
                          
                          <div className="flex flex-col items-end gap-2">
                            {/* 大纲转总纲 按钮 */}
                            <button
                              type="button"
                              onClick={handleOpenConvertMacroToGrandModal}
                              disabled={isConvertingMacroToGrand}
                              className={cn(
                                "flex items-center gap-1.5 px-3 py-1.5 font-extrabold text-xs rounded-xl shadow-sm transition-all border-0",
                                isConvertingMacroToGrand
                                  ? "bg-amber-500 text-white animate-pulse cursor-wait"
                                  : "bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-indigo-100"
                              )}
                              title="根据已有大纲（每1620章包含3篇大纲，不满1620章不生成）自动提炼顶层标准化1500~2000字总纲（包含核心剧情、设定变化、男主属性变化、时间线、空间线）"
                            >
                              <Sparkles className={cn("w-3.5 h-3.5", isConvertingMacroToGrand && "animate-spin")} />
                              {isConvertingMacroToGrand && convertingGrandProgress
                                ? `正在转换总纲 (${convertingGrandProgress.current}/${convertingGrandProgress.total})...`
                                : '大纲转总纲'}
                            </button>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setIsImportGrandOutlineModalOpen(true)}
                                className="flex items-center gap-1 px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-extrabold text-xs rounded-xl transition-colors shadow-sm cursor-pointer border border-indigo-200/60"
                                title="批量导入粘贴总纲文本"
                              >
                                <Upload className="w-3.5 h-3.5" />
                                导入
                              </button>
                              <button
                                onMouseDown={(e) => {
                                  if (e.button === 0) handleOutlineButtonPressStart('grand');
                                }}
                                onTouchStart={() => handleOutlineButtonPressStart('grand')}
                                onMouseUp={handleOutlineButtonPressEnd}
                                onMouseLeave={handleOutlineButtonPressEnd}
                                touch-action="none"
                                onTouchEnd={handleOutlineButtonPressEnd}
                                onClick={() => {
                                  handleOutlineButtonShortClick('grand', () => {
                                    const currentG = book.grandOutlines || [];
                                    const nextOrder = currentG.length + 1;
                                    const defaultTitle = formatGrandTitle(nextOrder);
                                    const newG: GrandOutline = {
                                      id: 'go_' + Date.now(),
                                      title: defaultTitle,
                                      outline: '',
                                      order: nextOrder
                                    };
                                    updateBook({ grandOutlines: [...currentG, newG] });
                                  });
                                }}
                                className="flex items-center gap-1 px-3 py-1.5 bg-indigo-600 text-white font-extrabold text-xs rounded-xl hover:bg-indigo-700 transition-colors shadow-sm cursor-pointer border-0"
                                title="短按在末尾新增，长按选择指定位置插入"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                新增一总纲
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-4">
                          {(book.grandOutlines || []).length === 0 ? (
                            <div className="bg-white p-8 rounded-2xl border border-dashed border-gray-200 text-center text-gray-400 text-sm font-medium">
                              暂无总纲内容，点击右上角“大纲转总纲”或“新增一总纲”开始策划！
                            </div>
                          ) : (
                            (book.grandOutlines || []).map((grand, idx) => (
                              <div key={grand.id} className="bg-white p-4 rounded-2xl border border-gray-150 shadow-sm relative group">
                                <div className="flex items-center justify-between gap-3 mb-2.5">
                                  <input
                                    className="flex-1 font-bold text-gray-800 bg-gray-50/60 hover:bg-gray-50 focus:bg-white border border-transparent hover:border-gray-150 focus:border-indigo-200 rounded-xl px-3 py-1.5 text-sm outline-none transition-all focus:ring-0"
                                    value={grand.title}
                                    onChange={e => {
                                      const currentG = [...(book.grandOutlines || [])];
                                      currentG[idx] = { ...currentG[idx], title: e.target.value };
                                      updateBook({ grandOutlines: currentG });
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleCopyOutlineCard(grand.id, grand.title, grand.outline || '')}
                                    className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all shrink-0 cursor-pointer border border-transparent hover:border-indigo-100"
                                    title={copiedOutlineCardId === grand.id ? "已复制到剪贴板！" : "合并复制标题与内容"}
                                  >
                                    {copiedOutlineCardId === grand.id ? (
                                      <Check className="w-4 h-4 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-4 h-4" />
                                    )}
                                  </button>
                                  <button 
                                    onClick={() => {
                                      const currentG = (book.grandOutlines || []).filter((_, i) => i !== idx);
                                      const reordered = currentG.map((g, i) => ({
                                        ...g,
                                        order: i + 1,
                                        title: formatGrandTitle(i + 1, g.title)
                                      }));
                                      updateBook({ grandOutlines: reordered });
                                    }}
                                    className="p-2 text-gray-400 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-all shrink-0 cursor-pointer border border-transparent hover:border-rose-100"
                                    title="删除该总纲"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                                <textarea
                                  className="w-full h-36 bg-gray-50 focus:bg-white border border-transparent hover:border-gray-150 focus:border-indigo-100 rounded-xl p-3.5 text-sm focus:ring-0 resize-none transition-all outline-none text-gray-700 leading-relaxed font-sans"
                                  placeholder="输入该总纲的顶层世界运转、终极史诗主线、各大纪元与全书最高命运脉络..."
                                  value={grand.outline || ''}
                                  onChange={e => {
                                    const currentG = [...(book.grandOutlines || [])];
                                    currentG[idx] = { ...currentG[idx], outline: e.target.value };
                                    updateBook({ grandOutlines: currentG });
                                  }}
                                />
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}

                    {outlineType === 'macro' && (
                      <div className="space-y-4">
                        <div className="flex justify-between items-center bg-transparent">
                          <div>
                            <h4 className="text-lg font-bold text-gray-800 flex items-center gap-1.5">
                              <span className="text-indigo-600 font-sans">■</span> 大纲维度 (大纲)
                            </h4>
                            <p className="text-xs text-gray-400 font-semibold mt-0.5">
                              每6卷卷纲提炼为一个大纲，每大纲覆盖540章（36段段纲），命名格式如：第1～540章、第541～1080章...
                            </p>
                          </div>
                          
                          <div className="flex flex-col items-end gap-2">
                            {/* 卷纲转大纲 按钮 */}
                            <button
                              type="button"
                              onClick={handleOpenConvertVolumeToMacroModal}
                              disabled={isConvertingVolumeToMacro}
                              className={cn(
                                "flex items-center gap-1.5 px-3 py-1.5 font-extrabold text-xs rounded-xl shadow-sm transition-all border-0",
                                isConvertingVolumeToMacro
                                  ? "bg-amber-500 text-white animate-pulse cursor-wait"
                                  : "bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-indigo-100"
                              )}
                              title="根据已有卷纲（每540章包含6卷卷纲，不满540章不生成）自动提炼标准化1200~1500字大纲（包含核心剧情、设定变化、男主属性变化、时间线、空间线）"
                            >
                              <Sparkles className={cn("w-3.5 h-3.5", isConvertingVolumeToMacro && "animate-spin")} />
                              {isConvertingVolumeToMacro && convertingMacroProgress
                                ? `正在转换大纲 (${convertingMacroProgress.current}/${convertingMacroProgress.total})...`
                                : '卷纲转大纲'}
                            </button>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setIsImportMacroOutlineModalOpen(true)}
                                className="flex items-center gap-1 px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-extrabold text-xs rounded-xl transition-colors shadow-sm cursor-pointer border border-indigo-200/60"
                                title="批量导入粘贴大纲文本"
                              >
                                <Upload className="w-3.5 h-3.5" />
                                导入
                              </button>
                              <button
                                onMouseDown={(e) => {
                                  if (e.button === 0) handleOutlineButtonPressStart('macro');
                                }}
                                onTouchStart={() => handleOutlineButtonPressStart('macro')}
                                onMouseUp={handleOutlineButtonPressEnd}
                                onMouseLeave={handleOutlineButtonPressEnd}
                                touch-action="none"
                                onTouchEnd={handleOutlineButtonPressEnd}
                                onClick={() => {
                                  handleOutlineButtonShortClick('macro', () => {
                                    const currentM = book.macroOutlines || [];
                                    const nextOrder = currentM.length + 1;
                                    const defaultTitle = formatMacroTitle(nextOrder);
                                    const newM: MacroOutline = {
                                      id: 'mo_' + Date.now(),
                                      title: defaultTitle,
                                      outline: '',
                                      order: nextOrder
                                    };
                                    updateBook({ macroOutlines: [...currentM, newM] });
                                  });
                                }}
                                className="flex items-center gap-1 px-3 py-1.5 bg-indigo-600 text-white font-extrabold text-xs rounded-xl hover:bg-indigo-700 transition-colors shadow-sm cursor-pointer border-0"
                                title="短按在末尾新增，长按选择指定位置插入"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                新增一大纲
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-4">
                          {(book.macroOutlines || []).length === 0 ? (
                            <div className="bg-white p-8 rounded-2xl border border-dashed border-gray-200 text-center text-gray-400 text-sm font-medium">
                              暂无大纲内容，点击右上角“卷纲转大纲”或“新增一大纲”开始策划！
                            </div>
                          ) : (
                            (book.macroOutlines || []).map((macro, idx) => (
                              <div key={macro.id} className="bg-white p-4 rounded-2xl border border-gray-150 shadow-sm relative group">
                                <div className="flex items-center justify-between gap-3 mb-2.5">
                                  <input
                                    className="flex-1 font-bold text-gray-800 bg-gray-50/60 hover:bg-gray-50 focus:bg-white border border-transparent hover:border-gray-150 focus:border-indigo-200 rounded-xl px-3 py-1.5 text-sm outline-none transition-all focus:ring-0"
                                    value={macro.title}
                                    onChange={e => {
                                      const currentM = [...(book.macroOutlines || [])];
                                      currentM[idx] = { ...currentM[idx], title: e.target.value };
                                      updateBook({ macroOutlines: currentM });
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleCopyOutlineCard(macro.id, macro.title, macro.outline || '')}
                                    className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all shrink-0 cursor-pointer border border-transparent hover:border-indigo-100"
                                    title={copiedOutlineCardId === macro.id ? "已复制到剪贴板！" : "合并复制标题与内容"}
                                  >
                                    {copiedOutlineCardId === macro.id ? (
                                      <Check className="w-4 h-4 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-4 h-4" />
                                    )}
                                  </button>
                                  <button 
                                    onClick={() => {
                                      const currentM = (book.macroOutlines || []).filter((_, i) => i !== idx);
                                      const reordered = currentM.map((m, i) => ({
                                        ...m,
                                        order: i + 1,
                                        title: formatMacroTitle(i + 1, m.title)
                                      }));
                                      updateBook({ macroOutlines: reordered });
                                    }}
                                    className="p-2 text-gray-400 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-all shrink-0 cursor-pointer border border-transparent hover:border-rose-100"
                                    title="删除该大纲"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                                <textarea
                                  className="w-full h-32 bg-gray-50 focus:bg-white border border-transparent hover:border-gray-150 focus:border-indigo-100 rounded-xl p-3.5 text-sm focus:ring-0 resize-none transition-all outline-none text-gray-700 leading-relaxed font-sans"
                                  placeholder="输入该大纲的宏观规划、跨卷重大冲突、核心大高潮与阶段演进脉络..."
                                  value={macro.outline || ''}
                                  onChange={e => {
                                    const currentM = [...(book.macroOutlines || [])];
                                    currentM[idx] = { ...currentM[idx], outline: e.target.value };
                                    updateBook({ macroOutlines: currentM });
                                  }}
                                />
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}

                    {outlineType === 'volume' && (
                      <div className="space-y-4">
                        <div className="flex justify-between items-center bg-transparent">
                          <div>
                            <h4 className="text-lg font-bold text-gray-800 flex items-center gap-1.5">
                              <span className="text-indigo-600 font-sans">■</span> 卷纲维度 (卷纲)
                            </h4>
                            <p className="text-xs text-gray-400 font-semibold mt-0.5">
                              每90章正文为一卷卷纲，命名格式如：第1～90章、第91～180章、第181～270章...
                            </p>
                          </div>
                          
                          <div className="flex flex-col items-end gap-2">
                            {/* 段纲转卷纲 按钮 (置于导入和新增一卷上面) */}
                            <button
                              type="button"
                              onClick={handleOpenConvertSegmentToVolumeModal}
                              disabled={isConvertingSegmentToVolume}
                              className={cn(
                                "flex items-center gap-1.5 px-3 py-1.5 font-extrabold text-xs rounded-xl shadow-sm transition-all border-0",
                                isConvertingSegmentToVolume
                                  ? "bg-amber-500 text-white animate-pulse cursor-wait"
                                  : "bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-indigo-100"
                              )}
                              title="根据已有段纲（每90章包含6段段纲，不满90章不生成）自动提炼标准化1000字卷纲（包含核心剧情、设定变化、男主属性变化、时间线、空间线）"
                            >
                              <Sparkles className={cn("w-3.5 h-3.5", isConvertingSegmentToVolume && "animate-spin")} />
                              {isConvertingSegmentToVolume && convertingVolumeProgress
                                ? `正在转换卷纲 (${convertingVolumeProgress.current}/${convertingVolumeProgress.total})...`
                                : '段纲转卷纲'}
                            </button>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setIsImportVolumeOutlineModalOpen(true)}
                                className="flex items-center gap-1 px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-extrabold text-xs rounded-xl transition-colors shadow-sm cursor-pointer border border-indigo-200/60"
                                title="批量导入粘贴卷纲文本"
                              >
                                <Upload className="w-3.5 h-3.5" />
                                导入
                              </button>
                              <button
                                onMouseDown={(e) => {
                                  if (e.button === 0) handleOutlineButtonPressStart('volume');
                                }}
                                onTouchStart={() => handleOutlineButtonPressStart('volume')}
                                onMouseUp={handleOutlineButtonPressEnd}
                                onMouseLeave={handleOutlineButtonPressEnd}
                                touch-action="none"
                                onTouchEnd={handleOutlineButtonPressEnd}
                                onClick={() => {
                                  handleOutlineButtonShortClick('volume', () => {
                                    const currentV = book.volumes || [];
                                    const nextOrder = currentV.length + 1;
                                    const defaultTitle = formatVolumeTitle(nextOrder);
                                    const newV: Volume = {
                                      id: 'vol_' + Date.now(),
                                      title: defaultTitle,
                                      outline: '',
                                      order: nextOrder
                                    };
                                    updateBook({ volumes: [...currentV, newV] });
                                  });
                                }}
                                className="flex items-center gap-1 px-3 py-1.5 bg-indigo-600 text-white font-extrabold text-xs rounded-xl hover:bg-indigo-700 transition-colors shadow-sm cursor-pointer border-0"
                                title="短按在末尾新增，长按选择指定位置插入"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                新增一卷
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-4">
                          {(book.volumes || []).length === 0 ? (
                            <div className="bg-white p-8 rounded-2xl border border-dashed border-gray-200 text-center text-gray-400 text-sm font-medium">
                              暂无卷纲内容，点击右上角“新增一卷”开始策划！
                            </div>
                          ) : (
                            (book.volumes || []).map((volume, idx) => (
                              <div key={volume.id} className="bg-white p-4 rounded-2xl border border-gray-150 shadow-sm relative group">
                                <div className="flex items-center justify-between gap-3 mb-2.5">
                                  <input
                                    className="flex-1 font-bold text-gray-800 bg-gray-50/60 hover:bg-gray-50 focus:bg-white border border-transparent hover:border-gray-150 focus:border-indigo-200 rounded-xl px-3 py-1.5 text-sm outline-none transition-all focus:ring-0"
                                    value={volume.title}
                                    onChange={e => {
                                      const currentV = [...(book.volumes || [])];
                                      currentV[idx] = { ...currentV[idx], title: e.target.value };
                                      updateBook({ volumes: currentV });
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleCopyOutlineCard(volume.id, volume.title, volume.outline || '')}
                                    className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all shrink-0 cursor-pointer border border-transparent hover:border-indigo-100"
                                    title={copiedOutlineCardId === volume.id ? "已复制到剪贴板！" : "合并复制标题与内容"}
                                  >
                                    {copiedOutlineCardId === volume.id ? (
                                      <Check className="w-4 h-4 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-4 h-4" />
                                    )}
                                  </button>
                                  <button 
                                    onClick={() => {
                                      const currentV = (book.volumes || []).filter((_, i) => i !== idx);
                                      const reordered = currentV.map((v, i) => ({
                                        ...v,
                                        order: i + 1,
                                        title: formatVolumeTitle(i + 1, v.title)
                                      }));
                                      updateBook({ volumes: reordered });
                                    }}
                                    className="p-2 text-gray-400 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-all shrink-0 cursor-pointer border border-transparent hover:border-rose-100"
                                    title="删除该卷纲"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                                <textarea
                                  className="w-full h-28 bg-gray-50 focus:bg-white border border-transparent hover:border-gray-150 focus:border-indigo-100 rounded-xl p-3.5 text-sm focus:ring-0 resize-none transition-all outline-none text-gray-700 leading-relaxed"
                                  placeholder="输入该卷纲的剧情安排、主要矛盾冲突与发展脉络..."
                                  value={volume.outline || ''}
                                  onChange={e => {
                                    const currentV = [...(book.volumes || [])];
                                    currentV[idx] = { ...currentV[idx], outline: e.target.value };
                                    updateBook({ volumes: currentV });
                                  }}
                                />
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}

                    {outlineType === 'segment' && (
                      <div className="space-y-4">
                        <div className="flex justify-between items-center bg-transparent">
                          <div>
                            <h4 className="text-lg font-bold text-gray-800 flex items-center gap-1.5">
                              <span className="text-indigo-600 font-sans">■</span> 段纲维度 (段纲)
                            </h4>
                            <p className="text-xs text-gray-400 font-semibold mt-0.5">
                              每15章正文为一段段纲，命名格式如：第1～15章、第16～30章、第31～45章...
                            </p>
                          </div>
                          
                          <div className="flex flex-col items-end gap-2">
                            {/* 章纲转段纲 按钮 (置于导入和新增一段上面) */}
                            <button
                              type="button"
                              onClick={handleOpenConvertChapterToSegmentModal}
                              disabled={isConvertingChapterToSegment}
                              className={cn(
                                "flex items-center gap-1.5 px-3 py-1.5 font-extrabold text-xs rounded-xl shadow-sm transition-all border-0",
                                isConvertingChapterToSegment
                                  ? "bg-amber-500 text-white animate-pulse cursor-wait"
                                  : "bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-indigo-100"
                              )}
                              title="根据已有章纲（每15章一组，不满15章不生成）自动提炼标准化800字段纲（包含核心剧情、设定变化、主角属性变化、时间线、空间线）"
                            >
                              <Sparkles className={cn("w-3.5 h-3.5", isConvertingChapterToSegment && "animate-spin")} />
                              {isConvertingChapterToSegment && convertingSegmentProgress
                                ? `正在转换段纲 (${convertingSegmentProgress.current}/${convertingSegmentProgress.total})...`
                                : '章纲转段纲'}
                            </button>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setIsImportSegmentOutlineModalOpen(true)}
                                className="flex items-center gap-1 px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-extrabold text-xs rounded-xl transition-colors shadow-sm cursor-pointer border border-indigo-200/60"
                                title="批量导入粘贴段纲文本"
                              >
                                <Upload className="w-3.5 h-3.5" />
                                导入
                              </button>
                              <button
                                onMouseDown={(e) => {
                                  if (e.button === 0) handleOutlineButtonPressStart('segment');
                                }}
                                onTouchStart={() => handleOutlineButtonPressStart('segment')}
                                onMouseUp={handleOutlineButtonPressEnd}
                                onMouseLeave={handleOutlineButtonPressEnd}
                                touch-action="none"
                                onTouchEnd={handleOutlineButtonPressEnd}
                                onClick={() => {
                                  handleOutlineButtonShortClick('segment', () => {
                                    const currentVS = book.volumeSegments || [];
                                    const nextOrder = currentVS.length + 1;
                                    const defaultTitle = formatSegmentTitle(nextOrder);
                                    const newVS: VolumeSegment = {
                                      id: 'vs_' + Date.now(),
                                      title: defaultTitle,
                                      outline: '',
                                      order: nextOrder
                                    };
                                    updateBook({ volumeSegments: [...currentVS, newVS] });
                                  });
                                }}
                                className="flex items-center gap-1 px-3 py-1.5 bg-indigo-600 text-white font-extrabold text-xs rounded-xl hover:bg-indigo-700 transition-colors shadow-sm cursor-pointer border-0"
                                title="短按在末尾新增，长按选择指定位置插入"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                新增一段
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-4">
                          {(book.volumeSegments || []).length === 0 ? (
                            <div className="bg-white p-8 rounded-2xl border border-dashed border-gray-200 text-center text-gray-400 text-sm font-medium">
                              暂无段纲内容，点击右上角“新增一段”开始策划！
                            </div>
                          ) : (
                            (book.volumeSegments || []).map((seg, idx) => (
                              <div key={seg.id} className="bg-white p-4 rounded-2xl border border-gray-150 shadow-sm relative group">
                                <div className="flex items-center justify-between gap-3 mb-2.5">
                                  <input
                                    className="flex-1 font-bold text-gray-800 bg-gray-50/60 hover:bg-gray-50 focus:bg-white border border-transparent hover:border-gray-150 focus:border-indigo-200 rounded-xl px-3 py-1.5 text-sm outline-none transition-all focus:ring-0"
                                    value={seg.title}
                                    onChange={e => {
                                      const currentS = [...(book.volumeSegments || [])];
                                      currentS[idx] = { ...currentS[idx], title: e.target.value };
                                      updateBook({ volumeSegments: currentS });
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleCopyOutlineCard(seg.id, seg.title, seg.outline || '')}
                                    className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all shrink-0 cursor-pointer border border-transparent hover:border-indigo-100"
                                    title={copiedOutlineCardId === seg.id ? "已复制到剪贴板！" : "合并复制标题与内容"}
                                  >
                                    {copiedOutlineCardId === seg.id ? (
                                      <Check className="w-4 h-4 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-4 h-4" />
                                    )}
                                  </button>
                                  <button 
                                    onClick={() => {
                                      const currentS = (book.volumeSegments || []).filter((_, i) => i !== idx);
                                      const reordered = currentS.map((s, i) => ({
                                        ...s,
                                        order: i + 1,
                                        title: formatSegmentTitle(i + 1, s.title)
                                      }));
                                      updateBook({ volumeSegments: reordered });
                                    }}
                                    className="p-2 text-gray-400 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-all shrink-0 cursor-pointer border border-transparent hover:border-rose-100"
                                    title="删除该段纲"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                                <textarea
                                  className="w-full h-28 bg-gray-50 focus:bg-white border border-transparent hover:border-gray-150 focus:border-indigo-100 rounded-xl p-3.5 text-sm focus:ring-0 resize-none transition-all outline-none text-gray-700 leading-relaxed"
                                  placeholder="输入该段纲的情节推进、关键事件与节奏安排..."
                                  value={seg.outline || ''}
                                  onChange={e => {
                                    const currentS = [...(book.volumeSegments || [])];
                                    currentS[idx] = { ...currentS[idx], outline: e.target.value };
                                    updateBook({ volumeSegments: currentS });
                                  }}
                                />
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}

                    {outlineType === 'chapter' && (
                      <div className="space-y-4">
                        <div id="chapter-outline-top-anchor" className="h-0" />
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-transparent">
                          <div>
                            <h4 className="text-lg font-bold text-gray-800 flex items-center gap-1.5">
                              <span className="text-indigo-600 font-sans">■</span> 章纲
                            </h4>
                          </div>

                          <div className="flex flex-col gap-2 items-end">
                            {/* 导入按钮上方：一键生成标题按钮 (大小UI与导入按钮完全一致，且对齐于导入按钮正上方) */}
                            <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-2">
                              <div className="hidden sm:block"></div>
                              <button
                                type="button"
                                id="btn-auto-generate-chapter-titles"
                                onClick={() => setIsGenerateTitlesModalOpen(true)}
                                className="col-start-2 h-8 px-3.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-extrabold text-xs rounded-xl transition-colors shadow-sm cursor-pointer border border-indigo-200/60 flex items-center justify-center gap-1.5 whitespace-nowrap"
                                title="一键生成标题：识别未命名章节并由AI阅读对应章节正文生成标题（≤8字）"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                                一键生成标题
                              </button>
                            </div>

                            {/* 置底, 导入, 新建一章, 正文转章纲 四个并列且大小一致的按钮 */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-center">
                              {/* 1. 置底 */}
                              <button
                                type="button"
                                id="btn-chapter-outline-scroll-bottom"
                                onClick={() => {
                                  const bottomEl = document.getElementById('chapter-outline-bottom-anchor');
                                  if (bottomEl) {
                                    bottomEl.scrollIntoView({ behavior: 'smooth', block: 'end' });
                                  }
                                }}
                                className="h-8 px-3.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-extrabold text-xs rounded-xl transition-colors shadow-sm cursor-pointer border border-indigo-200/60 flex items-center justify-center gap-1.5 whitespace-nowrap"
                                title="点击跳转至最底部最新一章的章纲位置"
                              >
                                <ArrowDownToLine className="w-3.5 h-3.5" />
                                置底
                              </button>

                              {/* 2. 导入 */}
                              <button
                                type="button"
                                id="btn-import-chapter-outline"
                                onClick={() => setIsImportChapterOutlineModalOpen(true)}
                                className="h-8 px-3.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-extrabold text-xs rounded-xl transition-colors shadow-sm cursor-pointer border border-indigo-200/60 flex items-center justify-center gap-1.5 whitespace-nowrap"
                                title="批量导入粘贴章纲文本并自动按章节识别提取"
                              >
                                <Upload className="w-3.5 h-3.5" />
                                导入
                              </button>

                              {/* 3. 新建一章 */}
                              <button
                                type="button"
                                id="btn-add-new-chapter"
                                onMouseDown={handleOutlineButtonPressStart}
                                onMouseUp={handleOutlineButtonPressEnd}
                                onMouseLeave={handleOutlineButtonPressEnd}
                                onTouchEnd={handleOutlineButtonPressEnd}
                                onClick={() => {
                                  handleOutlineButtonShortClick('chapter', () => {
                                    const nextOrder = book.chapters.length + 1;
                                    const isChineseStyle = book.chapters.some(ch => ch.title.match(/^第\s*[一二三四五六七八九十百千]+\s*章/));
                                    const defaultTitle = isChineseStyle
                                      ? `第${arabicToChinese(nextOrder)}章：未命名`
                                      : `第${nextOrder}章：未命名`;
                                    const newChapter: Chapter = {
                                      id: Date.now().toString(),
                                      title: defaultTitle,
                                      outline: '',
                                      content: '',
                                      order: nextOrder
                                    };
                                    updateBook({ chapters: [...book.chapters, newChapter] });
                                  });
                                }}
                                className="h-8 px-3.5 bg-indigo-600 text-white font-extrabold text-xs rounded-xl hover:bg-indigo-700 transition-colors shadow-sm cursor-pointer border-0 flex items-center justify-center gap-1.5 whitespace-nowrap"
                                title="短按在末尾新增，长按选择指定位置插入"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                新建一章
                              </button>

                              {/* 4. 正文转章纲 */}
                              <button
                                type="button"
                                id="btn-convert-body-to-outline"
                                onClick={handleOpenConvertToOutlineModal}
                                disabled={isConvertingContentToOutline}
                                className={cn(
                                  "h-8 px-3.5 font-extrabold text-xs rounded-xl shadow-sm transition-all border-0 flex items-center justify-center gap-1.5 whitespace-nowrap",
                                  isConvertingContentToOutline
                                    ? "bg-amber-500 text-white animate-pulse cursor-wait"
                                    : "bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-indigo-100"
                                )}
                                title="根据已有正文顺序读取，自动逐章生成标准化章纲（包含核心剧情、设定变化、主角属性变化、时间线、空间线，每章约500字）"
                              >
                                <Sparkles className={cn("w-3.5 h-3.5", isConvertingContentToOutline && "animate-spin")} />
                                {isConvertingContentToOutline && convertingProgress
                                  ? `转换中 (${convertingProgress.current}/${convertingProgress.total})`
                                  : '正文转章纲'}
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* 转换进度提示条 */}
                        {isConvertingContentToOutline && convertingProgress && (
                          <div className="bg-indigo-50/80 border border-indigo-200 rounded-2xl p-3.5 flex items-center justify-between shadow-sm animate-pulse">
                            <div className="flex items-center gap-2.5">
                              <Sparkles className="w-4 h-4 text-indigo-600 animate-spin" />
                              <span className="text-xs font-bold text-indigo-900">
                                正在读取正文并生成标准化章纲：正在处理【{convertingProgress.chapterTitle}】（第 {convertingProgress.current} / {convertingProgress.total} 章，每章约500字）...
                              </span>
                            </div>
                            <span className="text-xs font-mono font-bold text-indigo-700">
                              {Math.round((convertingProgress.current / convertingProgress.total) * 100)}%
                            </span>
                          </div>
                        )}

                        <div className="space-y-4">
                          {book.chapters.length === 0 ? (
                            <div className="bg-white p-8 rounded-2xl border border-dashed border-gray-200 text-center text-gray-400 text-sm font-medium">
                              暂无单章大纲内容，点击上方“新建一章”开始策划！
                            </div>
                          ) : (
                            book.chapters.map((chapter, idx) => {
                              const viewMode = chapterOutlineViewModeMap[chapter.id] || 'plain';
                              const isPlain = viewMode === 'plain';
                              const currentOutlineValue = isPlain
                                ? getChapterPlainOutline(chapter)
                                : getChapterStructuredOutline(chapter);

                              return (
                              <Fragment key={chapter.id}>
                              <div id={`chapter-card-${chapter.id}`} className="bg-white p-4 rounded-2xl border border-gray-150 shadow-sm relative group">
                                <div className="flex items-center justify-between gap-2.5 mb-2.5">
                                  <input
                                    className="flex-1 font-bold text-gray-800 bg-gray-50/60 hover:bg-gray-50 focus:bg-white border border-transparent hover:border-gray-150 focus:border-indigo-200 rounded-xl px-3 py-1.5 text-sm outline-none transition-all focus:ring-0"
                                    value={chapter.title}
                                    onChange={e => {
                                      const updated = [...book.chapters];
                                      updated[idx].title = e.target.value;
                                      updateBook({ chapters: updated });
                                    }}
                                  />

                                  {/* 章纲复制按钮：位于大白话/结构化按钮左侧，一次性合并复制章节标题+合并章节内容 */}
                                  <button
                                    type="button"
                                    id={`btn-copy-chapter-outline-${chapter.id}`}
                                    onClick={() => handleCopyChapterOutline(chapter)}
                                    className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all shrink-0 cursor-pointer border border-transparent hover:border-indigo-100 font-sans"
                                    title={copiedOutlineCardId === chapter.id ? "已复制到剪贴板！" : "合并复制章节标题与章纲内容"}
                                  >
                                    {copiedOutlineCardId === chapter.id ? (
                                      <Check className="w-4 h-4 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-4 h-4" />
                                    )}
                                  </button>

                                  {/* 切换章纲版本按钮（大白话版本 / 结构化版本），位于生成章纲按钮左侧 */}
                                  <button
                                    type="button"
                                    id={`btn-toggle-outline-version-${chapter.id}`}
                                    onClick={() => {
                                      setChapterOutlineViewModeMap(prev => ({
                                        ...prev,
                                        [chapter.id]: isPlain ? 'structured' : 'plain'
                                      }));
                                    }}
                                    className={cn(
                                      "px-2.5 py-1.5 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer border shadow-2xs active:scale-95 shrink-0",
                                      isPlain
                                        ? "bg-amber-50/90 hover:bg-amber-100 text-amber-800 border-amber-200"
                                        : "bg-emerald-50/90 hover:bg-emerald-100 text-emerald-800 border-emerald-200"
                                    )}
                                    title={`当前显示：${isPlain ? '大白话版本' : '结构化版本'}（点击切换为${isPlain ? '结构化版本' : '大白话版本'}）`}
                                  >
                                    <span className={cn("w-1.5 h-1.5 rounded-full", isPlain ? "bg-amber-500" : "bg-emerald-500")} />
                                    <span>{isPlain ? '大白话' : '结构化'}</span>
                                  </button>

                                  {/* Sparkles Chapter Outline Creation Button */}
                                  <button
                                    id={`btn-generate-chapter-outline-${chapter.id}`}
                                    onMouseDown={(e) => startOutlineCreationPress(e, chapter.id)}
                                    onMouseUp={endOutlineCreationPress}
                                    onMouseLeave={endOutlineCreationPress}
                                    onTouchStart={(e) => startOutlineCreationPress(e, chapter.id)}
                                    onTouchEnd={endOutlineCreationPress}
                                    onClick={(e) => dealOutlineCreationClick(e, chapter.id)}
                                    disabled={generatingOutlineId === chapter.id}
                                    className="p-2 text-indigo-650 hover:text-indigo-800 hover:bg-indigo-50 rounded-xl transition-all shrink-0 cursor-pointer border border-transparent hover:border-indigo-100 font-sans flex items-center justify-center gap-1"
                                    title="点击：生成本章约500字大白话章纲（若本章正文超过1000字，将严格依据现有正文提炼而非重新构思）&#10;长按：配置单章大纲参考格式"
                                  >
                                    {generatingOutlineId === chapter.id ? (
                                      <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                                    ) : (
                                      <Sparkles className="w-4 h-4" />
                                    )}
                                  </button>
                                  
                                  {/* Edit Chapter Outline Button */}
                                  <button
                                    id={`btn-edit-chapter-outline-${chapter.id}`}
                                    onClick={() => {
                                      setCurrentChapterIndex(idx);
                                      setEditingChapterOutlineVersion(isPlain ? 'plain' : 'structured');
                                      setEditingChapterOutlineContent(currentOutlineValue);
                                      setEditingPreviousSummaryContent(chapter.previousSummary || '');
                                      setIsEditChapterOutlineModalOpen(true);
                                    }}
                                    className="p-2 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded-xl transition-all shrink-0 cursor-pointer border border-transparent hover:border-indigo-100 font-sans flex items-center justify-center gap-1 text-xs font-semibold"
                                    title="编辑本章章纲"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                    <span className="hidden sm:inline">编辑</span>
                                  </button>

                                  <button 
                                    onClick={() => {
                                      const updated = book.chapters.filter((_, i) => i !== idx);
                                      updateBook({ chapters: updated });
                                      if (currentChapterIndex >= updated.length && updated.length > 0) {
                                        setCurrentChapterIndex(updated.length - 1);
                                      }
                                    }}
                                    className="p-2 text-gray-400 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-all shrink-0 cursor-pointer border border-transparent hover:border-rose-100 font-sans"
                                    title="删除该章节与大纲"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                                <textarea
                                  className="w-full h-28 bg-gray-50 focus:bg-white border border-transparent hover:border-gray-150 focus:border-indigo-100 rounded-xl p-3.5 text-sm focus:ring-0 resize-none transition-all outline-none text-gray-700 leading-relaxed font-sans"
                                  placeholder={isPlain 
                                    ? "输入本章大白话版本章纲（约500字通俗情节脉络，供正文写作时优先提取）..." 
                                    : "输入本章结构化版本章纲（含核心剧情、设定变化、主角属性变化、时间线、空间线，供生成段纲与快速回忆使用）..."
                                  }
                                  value={currentOutlineValue}
                                  onChange={e => {
                                    const val = e.target.value;
                                    const updated = [...book.chapters];
                                    const target = { ...updated[idx] };
                                    if (isPlain) {
                                      target.plainOutline = val;
                                      target.outline = val || target.structuredOutline || '';
                                    } else {
                                      target.structuredOutline = val;
                                      if (val.trim().length > 0) {
                                        target.isStructuredOutline = true;
                                      }
                                      if (!target.plainOutline) {
                                        target.outline = val;
                                      }
                                    }
                                    updated[idx] = target;
                                    updateBook({ chapters: updated });
                                  }}
                                />
                              </div>

                              {/* 两个章纲文本框之间的缝隙中的加号按钮 */}
                              {idx < book.chapters.length - 1 && (
                                <div className="relative py-0.5 -my-1 flex items-center justify-center group/insert select-none">
                                  <div className="absolute inset-0 flex items-center" aria-hidden="true">
                                    <div className="w-full border-t border-dashed border-gray-200 group-hover/insert:border-indigo-300 transition-colors" />
                                  </div>
                                  <div className="relative flex items-center justify-center">
                                    <button
                                      type="button"
                                      id={`btn-insert-chapter-gap-${idx}`}
                                      onClick={() => handleInsertChapterBetween(idx)}
                                      className="h-6 px-3 bg-white hover:bg-indigo-50 text-gray-400 hover:text-indigo-600 border border-gray-200 hover:border-indigo-300 rounded-full text-xs font-semibold transition-all shadow-2xs cursor-pointer flex items-center gap-1.5 active:scale-95 group-hover/insert:border-indigo-300 group-hover/insert:text-indigo-600 group-hover/insert:shadow-xs"
                                      title={`在【${chapter.title}】与【${book.chapters[idx + 1]?.title}】之间插入新章节，后续章节号自动顺延`}
                                    >
                                      <Plus className="w-3.5 h-3.5 text-indigo-500 group-hover/insert:rotate-90 transition-transform duration-200" />
                                      <span className="text-[11px] font-medium">插入新章</span>
                                    </button>
                                  </div>
                                </div>
                              )}
                              </Fragment>
                              );
                            })
                          )}

                          {/* 最后一个章节文本框的下面增加 新建一章按钮 和 置顶按钮 */}
                          {book.chapters.length > 0 && (
                            <div className="flex items-center justify-center gap-3 pt-2 pb-1">
                              <button
                                type="button"
                                id="btn-bottom-add-chapter"
                                onMouseDown={handleOutlineButtonPressStart}
                                onMouseUp={handleOutlineButtonPressEnd}
                                onMouseLeave={handleOutlineButtonPressEnd}
                                onTouchEnd={handleOutlineButtonPressEnd}
                                onClick={() => {
                                  handleOutlineButtonShortClick('chapter', () => {
                                    const nextOrder = book.chapters.length + 1;
                                    const isChineseStyle = book.chapters.some(ch => ch.title.match(/^第\s*[一二三四五六七八九十百千]+\s*章/));
                                    const defaultTitle = isChineseStyle
                                      ? `第${arabicToChinese(nextOrder)}章：未命名`
                                      : `第${nextOrder}章：未命名`;
                                    const newChapter: Chapter = {
                                      id: Date.now().toString(),
                                      title: defaultTitle,
                                      outline: '',
                                      content: '',
                                      order: nextOrder
                                    };
                                    updateBook({ chapters: [...book.chapters, newChapter] });
                                  });
                                }}
                                className="h-9 px-5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-xl transition-all shadow-sm cursor-pointer border-0 flex items-center justify-center gap-1.5 active:scale-95"
                                title="短按在末尾新增，长按选择指定位置插入"
                              >
                                <Plus className="w-4 h-4" />
                                新建一章
                              </button>

                              <button
                                type="button"
                                id="btn-bottom-scroll-top"
                                onClick={() => {
                                  const topEl = document.getElementById('chapter-outline-top-anchor');
                                  if (topEl) {
                                    topEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                  } else {
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                  }
                                }}
                                className="h-9 px-5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-extrabold text-xs rounded-xl transition-all shadow-sm cursor-pointer border border-indigo-200/60 flex items-center justify-center gap-1.5 active:scale-95"
                                title="一键跳跃到顶部"
                              >
                                <ArrowUpToLine className="w-4 h-4" />
                                置顶
                              </button>
                            </div>
                          )}

                          <div id="chapter-outline-bottom-anchor" className="h-1" />
                        </div>
                      </div>
                    )}

                    {(outlineType === 'future' || outlineType === 'draft') && (
                      <div className="space-y-4">
                        {/* Header Row of Future Dimension */}
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-transparent">
                          <div>
                            <h4 className="text-lg font-bold text-gray-800 flex items-center gap-1.5">
                              <span className="text-indigo-600 font-sans">■</span> 后续维度 (后续规划与未来场景)
                            </h4>
                            <p className="text-xs text-gray-400 font-semibold mt-0.5">
                              支持添加无限个后续规划文本框（包含后续剧情、设定变化、人物弧光、剧情走向、场景画面）。生成章纲时将结合前文进度，严格以全文节奏向未来场景靠拢且绝不抢跑。
                            </p>
                          </div>

                          <div className="flex items-center gap-2 self-stretch sm:self-auto justify-end">
                            <button
                              type="button"
                              onClick={handleAddFutureOutline}
                              className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-xs font-bold rounded-xl shadow-sm transition-all cursor-pointer select-none"
                            >
                              <Plus className="w-4 h-4" />
                              新增后续
                            </button>
                          </div>
                        </div>

                        {/* List of Future Outline Items */}
                        {(!book.futureOutlines || book.futureOutlines.length === 0) ? (
                          <div className="bg-white p-12 rounded-2xl border border-gray-150 shadow-sm text-center flex flex-col items-center justify-center space-y-3">
                            <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-600 mb-1">
                              <Target className="w-6 h-6" />
                            </div>
                            <h5 className="font-bold text-gray-700 text-sm">暂无后续规划节点</h5>
                            <p className="text-xs text-gray-400 max-w-md leading-relaxed">
                              在此添加未来期望发生的剧情走向、人物心境蜕变、世界观设定演变或高潮场景。AI生成章纲时会根据章节跨度有节奏地埋下伏笔并逐步靠近。
                            </p>
                            <button
                              type="button"
                              onClick={handleAddFutureOutline}
                              className="mt-2 flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition-all cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                              立即新增第一个后续规划
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-5">
                            {book.futureOutlines.map((item, index) => {
                              const isGenNote = generatingConnectionNoteId === item.id;
                              
                              const typeColorMap: Record<FutureItemType, { bg: string; text: string; border: string }> = {
                                '后续剧情': { bg: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-200' },
                                '设定变化': { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
                                '人物弧光': { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
                                '剧情走向': { bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200' },
                                '场景画面': { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' }
                              };
                              const activeColor = typeColorMap[item.type] || typeColorMap['后续剧情'];

                              return (
                                <div
                                  key={item.id}
                                  className="bg-white rounded-2xl border border-gray-150 shadow-sm p-4 sm:p-5 space-y-4 hover:border-indigo-200 transition-all"
                                >
                                  {/* Item Header Row: Number, Type, Target Scope, Summary, Actions */}
                                  <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 pb-3 border-b border-gray-100">
                                    <div className="flex flex-wrap items-center gap-2 flex-1 w-full lg:w-auto">
                                      {/* Order Badge */}
                                      <span className="px-2.5 py-1.5 bg-gray-100 text-gray-700 text-xs font-mono font-black rounded-xl border border-gray-200 shrink-0 select-none">
                                        #{item.order || index + 1}
                                      </span>

                                      {/* Type Selector Dropdown */}
                                      <div className="relative shrink-0">
                                        <select
                                          value={item.type}
                                          onChange={e => handleUpdateFutureOutline(item.id, { type: e.target.value as FutureItemType })}
                                          className={cn(
                                            "text-xs font-bold py-1.5 px-3 rounded-xl border appearance-none pr-7 cursor-pointer transition-all outline-none",
                                            activeColor.bg,
                                            activeColor.text,
                                            activeColor.border
                                          )}
                                        >
                                          <option value="后续剧情">后续剧情</option>
                                          <option value="设定变化">设定变化</option>
                                          <option value="人物弧光">人物弧光</option>
                                          <option value="剧情走向">剧情走向</option>
                                          <option value="场景画面">场景画面</option>
                                        </select>
                                        <ChevronDown className={cn("w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none", activeColor.text)} />
                                      </div>

                                      {/* Target Chapter Scope Input */}
                                      <div className="relative shrink-0 w-full sm:w-44">
                                        <input
                                          type="text"
                                          value={item.targetChapterScope || ''}
                                          onChange={e => handleUpdateFutureOutline(item.id, { targetChapterScope: e.target.value })}
                                          placeholder="预计章节 (如: 第30章±5章)"
                                          className="w-full text-xs font-semibold py-1.5 pl-7 pr-2.5 bg-gray-50/70 hover:bg-gray-50 focus:bg-white border border-gray-200 focus:border-indigo-300 rounded-xl outline-none transition-all placeholder:text-gray-400"
                                        />
                                        <Target className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                      </div>

                                      {/* Summary Input */}
                                      <input
                                        type="text"
                                        value={item.summary || ''}
                                        onChange={e => handleUpdateFutureOutline(item.id, { summary: e.target.value })}
                                        placeholder="在此输入后续内容概括（如：林凡突破结丹期，与徐清雪重逢解开误会）..."
                                        className="flex-1 min-w-[200px] text-xs font-bold text-gray-800 py-1.5 px-3 bg-gray-50/70 hover:bg-gray-50 focus:bg-white border border-gray-200 focus:border-indigo-300 rounded-xl outline-none transition-all placeholder:text-gray-400"
                                      />
                                    </div>

                                    {/* Action Buttons: AI generate note, move up, move down, delete */}
                                    <div className="flex items-center gap-1.5 shrink-0 self-end lg:self-center">
                                      <button
                                        type="button"
                                        disabled={isGenNote}
                                        onClick={() => handleGenerateFutureConnectionNote(item)}
                                        className={cn(
                                          "flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border transition-all cursor-pointer select-none",
                                          isGenNote
                                            ? "bg-indigo-50 text-indigo-400 border-indigo-100 cursor-not-allowed"
                                            : "bg-indigo-50/80 hover:bg-indigo-100 text-indigo-700 border-indigo-200/80 hover:border-indigo-300 active:scale-95"
                                        )}
                                        title="根据前文进展与设定，由AI自动规划连接说明"
                                      >
                                        {isGenNote ? (
                                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                          <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                                        )}
                                        <span>{isGenNote ? '正在规划连接...' : 'AI生成连接说明'}</span>
                                      </button>

                                      <button
                                        type="button"
                                        disabled={index === 0}
                                        onClick={() => handleMoveFutureOutline(item.id, 'up')}
                                        className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                                        title="上移"
                                      >
                                        <ArrowUp className="w-4 h-4" />
                                      </button>

                                      <button
                                        type="button"
                                        disabled={index === (book.futureOutlines?.length || 1) - 1}
                                        onClick={() => handleMoveFutureOutline(item.id, 'down')}
                                        className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                                        title="下移"
                                      >
                                        <ArrowDown className="w-4 h-4" />
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleDeleteFutureOutline(item.id)}
                                        className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                                        title="删除此后续规划"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Two Main Sections: Future Scene & Connection Note */}
                                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                    {/* 1. 后续场景 (用户专属撰写 · 模型不可更改) */}
                                    <div className="flex flex-col space-y-2 bg-gray-50/50 p-3.5 rounded-xl border border-gray-150/80">
                                      <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-xs font-black text-gray-800 flex items-center gap-1">
                                            <span>🔮</span> 后续场景
                                          </span>
                                          <span className="text-[10px] px-2 py-0.5 bg-indigo-100/80 text-indigo-700 font-bold rounded-md">
                                            用户专属撰写 · 模型不可更改
                                          </span>
                                        </div>
                                      </div>
                                      <p className="text-[11px] text-gray-400">
                                        在此详述您撰写的未来场景画面、高潮冲突或关键节点（模型在生成章纲时不可擅自篡改此设定）。
                                      </p>
                                      <textarea
                                        value={item.scene || ''}
                                        onChange={e => handleUpdateFutureOutline(item.id, { scene: e.target.value })}
                                        placeholder="在此输入您构想的后续场景详细内容..."
                                        rows={6}
                                        className="w-full flex-1 p-3 bg-white border border-gray-200 focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 rounded-xl text-xs leading-relaxed outline-none transition-all resize-y select-text"
                                        style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
                                        onKeyDown={e => e.stopPropagation()}
                                        onMouseUp={e => e.stopPropagation()}
                                      />
                                    </div>

                                    {/* 2. 连接说明 (过渡路径与铺垫步骤 · 支持用户与AI协同修改) */}
                                    <div className="flex flex-col space-y-2 bg-gray-50/50 p-3.5 rounded-xl border border-gray-150/80">
                                      <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-xs font-black text-gray-800 flex items-center gap-1">
                                            <span>🌉</span> 连接说明
                                          </span>
                                          <span className="text-[10px] px-2 py-0.5 bg-emerald-100/80 text-emerald-700 font-bold rounded-md">
                                            支持用户与AI协同规划修改
                                          </span>
                                        </div>

                                        <button
                                          type="button"
                                          disabled={isGenNote}
                                          onClick={() => handleGenerateFutureConnectionNote(item)}
                                          className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer transition-colors"
                                        >
                                          <Sparkles className="w-3 h-3" />
                                          AI润色规划
                                        </button>
                                      </div>
                                      <p className="text-[11px] text-gray-400">
                                        指如何基于前文和目前的剧情进度，在用户指定的章节数中，衔接到用户撰写的后续场景。
                                      </p>
                                      <textarea
                                        value={item.connectionNote || ''}
                                        onChange={e => handleUpdateFutureOutline(item.id, { connectionNote: e.target.value })}
                                        placeholder="在此输入过渡连接说明（例如各章节的前置伏笔、情节发酵、阶段转折），或点击右上角「AI生成连接说明」由模型自动规划..."
                                        rows={6}
                                        className="w-full flex-1 p-3 bg-white border border-gray-200 focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 rounded-xl text-xs leading-relaxed outline-none transition-all resize-y select-text"
                                        style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
                                        onKeyDown={e => e.stopPropagation()}
                                        onMouseUp={e => e.stopPropagation()}
                                      />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}

                            {/* Bottom Buttons: Add new item & Top jump */}
                            <div className="flex items-center justify-between pt-2">
                              <button
                                type="button"
                                onClick={handleAddFutureOutline}
                                className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all cursor-pointer select-none active:scale-95"
                              >
                                <Plus className="w-4 h-4" />
                                新建一个后续规划
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                                className="flex items-center gap-1.5 px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs rounded-xl border border-gray-200 transition-all cursor-pointer select-none"
                              >
                                <ArrowUpToLine className="w-4 h-4" />
                                置顶
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'body' && (
            <motion.div
              key="body"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="flex-1 flex flex-col overflow-hidden"
            >
              {/* Toolbar for Body */}
              <div className="px-3 sm:px-5 py-2 flex flex-col bg-white border-b">
                <div className="flex justify-between items-center py-1">
                  {/* Action Buttons Container */}
                  <div className="flex flex-col gap-2 w-full">
                    {/* Row 1: Directory + Write + Chapter Number (Left) | Word Count + Continue (Right) */}
                    <div className="flex items-center justify-between w-full gap-2">
                      <div className="flex items-center gap-2 shrink min-w-0">
                        <button 
                          onClick={() => setIsSidebarOpen(true)}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 hover:bg-gray-100 rounded-lg text-xs font-bold text-gray-500 transition-colors border border-gray-150 cursor-pointer select-none shrink-0"
                        >
                          <Menu className="w-3.5 h-3.5" />
                          目录
                        </button>

                        <button
                          onMouseDown={startLongPress}
                          onMouseUp={endLongPress}
                          onMouseLeave={endLongPress}
                          onTouchStart={startLongPress}
                          onTouchEnd={endLongPress}
                          onContextMenu={(e) => {
                            e.preventDefault();
                          }}
                          onClick={handleClick}
                          disabled={isGenerating || isOptimizing}
                          className="flex items-center gap-1 px-3.5 py-1.5 bg-indigo-600 font-bold hover:bg-indigo-700 text-white rounded-lg text-xs transition-all active:scale-95 cursor-pointer select-none disabled:opacity-50 h-7.5 shrink-0"
                          title="点击一键写作 / 长按可编辑AI创意提示词"
                        >
                          写作
                        </button>

                        {/* 章节编号 display - Clickable to edit chapter outline */}
                        <button
                          onClick={() => {
                            setIsEditChapterOutlineModalOpen(true);
                            setEditingChapterOutlineContent(book?.chapters[currentChapterIndex]?.outline || '');
                            setEditingPreviousSummaryContent(book?.chapters[currentChapterIndex]?.previousSummary || '');
                          }}
                          className="font-mono text-xs font-black bg-indigo-50/90 hover:bg-indigo-100 border border-indigo-200/80 text-indigo-700 px-2.5 py-1 rounded-lg select-none transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 shadow-2xs group shrink-0"
                          title="点击可编辑本章章纲内容并保存"
                        >
                          <span>第 {currentChapterIndex + 1} 章章纲</span>
                          <Edit3 className="w-3 h-3 text-indigo-500 group-hover:text-indigo-700 transition-colors" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {/* 字数按钮 (扩/缩写)：移至第一行右侧（替代已删除的字体调节按钮），确保每个按钮均能完整显示且不重叠 */}
                        <button
                          onMouseDown={startResizePress}
                          onMouseUp={endResizePress}
                          onMouseLeave={endResizePress}
                          onTouchStart={startResizePress}
                          onTouchEnd={endResizePress}
                          onClick={dealResizeClick}
                          disabled={isOptimizing || isGenerating}
                          className="text-xs font-bold text-gray-650 hover:text-indigo-650 bg-gray-50 hover:bg-indigo-50 active:scale-95 disabled:opacity-60 disabled:pointer-events-none px-3 py-1.5 rounded-lg border border-gray-200 hover:border-indigo-200 hover:shadow-xs flex items-center gap-1.5 transition-all cursor-pointer group select-none relative h-7.5 shrink-0"
                          title="点击字数：一键扩/缩写，长按：编辑字数调整提示词"
                        >
                          {isOptimizing ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-gray-400 group-hover:text-indigo-500 transition-colors" />
                          )}
                          <span>{(book.chapters[currentChapterIndex]?.content || '').length}</span>
                        </button>

                        {/* 续 (Continue) Button */}
                        <button
                          onMouseDown={startContinueLongPress}
                          onMouseUp={endContinueLongPress}
                          onMouseLeave={endContinueLongPress}
                          onTouchStart={startContinueLongPress}
                          onTouchEnd={endContinueLongPress}
                          onContextMenu={(e) => {
                            e.preventDefault();
                          }}
                          onClick={handleContinueClick}
                          disabled={isGenerating || isOptimizing || isContinuingPreset}
                          className="flex items-center justify-center w-7.5 h-7.5 rounded-full bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 font-black text-xs shadow-xs transition-all active:scale-95 cursor-pointer select-none disabled:opacity-50 shrink-0"
                          title="点击一键续写 / 长按可编辑续写下一章的提示词"
                        >
                          {isContinuingPreset ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                          ) : '续'}
                        </button>
                      </div>
                    </div>

                    {/* Row 2: Copy + Format + Import (Left) | Refine (Right) */}
                    <div className="flex items-center justify-between w-full gap-2">
                      <div className="flex items-center gap-2 shrink min-w-0">
                        <button
                          onClick={handleCopyContent}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 hover:bg-gray-100 text-gray-750 hover:text-gray-900 border border-gray-200 rounded-lg text-xs font-bold transition-all shadow-xs active:scale-95 whitespace-nowrap cursor-pointer select-none h-7.5 shrink-0"
                          title="复制：一键复制当前章节名与正文内容"
                        >
                          <Copy className="w-3.5 h-3.5 text-gray-500" />
                          复制
                        </button>
                        <button
                          onClick={splitParagraphs}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 hover:text-indigo-800 border border-indigo-100 hover:border-indigo-200 rounded-lg text-xs font-bold transition-all shadow-xs active:scale-95 whitespace-nowrap cursor-pointer select-none h-7.5 shrink-0"
                          title="排版：句号智能分段，自动将「xxxx：\n“xxxx”」及「xxxx：“xxxx”」规范转换为「xxxx。\n“xxxx”」"
                        >
                          <Scissors className="w-3.5 h-3.5" />
                          排版
                        </button>
                        <button
                          onClick={() => setIsImportBodyModalOpen(true)}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 hover:text-indigo-800 border border-indigo-200/70 rounded-lg text-xs font-bold transition-all shadow-xs active:scale-95 whitespace-nowrap cursor-pointer select-none h-7.5 shrink-0"
                          title="导入正文：支持上传txt文件批量导入各章节正文（亦可通过长按底部栏“正文”按钮进入）"
                        >
                          <Upload className="w-3.5 h-3.5 text-indigo-600" />
                          导入
                        </button>
                      </div>

                      {/* Action buttons: 安 (Audit) and 精修 (Refine) */}
                      <div className="flex items-center gap-2 shrink-0">
                        {/* 安 (Content Audit & Revision) Button */}
                        <button
                          onMouseDown={startAuditPress}
                          onMouseUp={endAuditPress}
                          onMouseLeave={endAuditPress}
                          onTouchStart={startAuditPress}
                          onTouchEnd={endAuditPress}
                          onContextMenu={(e) => {
                            e.preventDefault();
                          }}
                          onClick={dealAuditClick}
                          disabled={isOptimizing || isGenerating || isAuditLoading || !(book.chapters[currentChapterIndex]?.content)}
                          className="text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 hover:text-emerald-800 border border-emerald-200 hover:border-emerald-300 disabled:opacity-60 disabled:pointer-events-none px-3 py-1.5 rounded-full shadow-xs active:scale-95 flex items-center gap-1 transition-all cursor-pointer select-none shrink-0 relative h-7.5"
                          title="点击内容审核与修正 / 长按可编辑审核提示词"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                          <span>安</span>
                        </button>

                        {/* Sparkles refine button */}
                        <button
                          onMouseDown={startRefinePress}
                          onMouseUp={endRefinePress}
                          onMouseLeave={endRefinePress}
                          onTouchStart={startRefinePress}
                          onTouchEnd={endRefinePress}
                          onContextMenu={(e) => {
                            e.preventDefault();
                          }}
                          onClick={dealRefineClick}
                          disabled={isOptimizing || isGenerating || isAuditLoading || !(book.chapters[currentChapterIndex]?.content)}
                          className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 disabled:pointer-events-none px-3.5 py-1.5 rounded-full shadow-md active:scale-95 hover:shadow-lg flex items-center gap-1.5 transition-all cursor-pointer select-none shrink-0 relative h-7.5"
                          title="点击精修：全方位9维指标调优，长按：编辑精修提示词"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-white animate-pulse" />
                          <span>精修</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Editor Pane */}
              <div className="flex-1 p-3 md:p-4 overflow-y-auto relative bg-gray-50/10">
                {isOptimizing && (
                  <div className="absolute inset-0 bg-white/75 backdrop-blur-[2px] z-20 flex flex-col items-center justify-center gap-3">
                    <Loader2 className="w-10 h-10 animate-spin text-indigo-600" />
                    <p className="text-sm font-bold text-indigo-700 animate-pulse text-center max-w-md px-4">{optimizingMessage}</p>
                    <p className="text-xs text-gray-400">系统将深度重组小说的词组张力，并重新分析与校对全书评分。</p>
                  </div>
                )}
                {isGenerating && (
                  <div className="absolute inset-0 bg-white/90 backdrop-blur-[3px] z-20 flex flex-col items-center justify-center p-6 text-center">
                    <div className="bg-indigo-50/95 p-6 rounded-3xl border border-indigo-100 shadow-xl max-w-sm w-full space-y-4 animate-in fade-in zoom-in-95 duration-200">
                      <div className="flex justify-center">
                        <Loader2 className="w-10 h-10 animate-spin text-indigo-600 animate-duration-1000" />
                      </div>
                      
                      <div className="space-y-1">
                        <h4 className="font-extrabold text-gray-800 text-sm">小说 AI 智笔生成中 (三步联合流程)</h4>
                        <p className="text-[10px] text-gray-400">正本清源，高保真度人设演进及大纲写作</p>
                      </div>

                      <div className="space-y-2.5 text-left border-t border-gray-150/55 pt-3">
                        {/* Step 1 */}
                        <div className="flex items-center gap-2.5">
                          <div className={cn(
                            "w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold leading-none shrink-0 transition-colors",
                            generationStep === 'pre' 
                              ? "bg-indigo-600 text-white animate-pulse" 
                              : (generationStep === 'body' || generationStep === 'post' || generationStep === 'idle') 
                                ? "bg-emerald-500 text-white font-mono font-black"
                                : "bg-gray-150 text-gray-400 border border-gray-200"
                          )}>
                            {(generationStep === 'body' || generationStep === 'post' || generationStep === 'idle') ? '✓' : '1'}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className={cn(
                              "text-xs font-bold text-gray-700 truncate",
                              generationStep === 'pre' && "text-indigo-600 font-extrabold"
                            )}>步骤一：设定前瞻性规划与微调</p>
                            <p className="text-[9px] text-gray-400 truncate">对齐本章大纲，预演并同步卡片人设、物品等</p>
                          </div>
                        </div>

                        {/* Step 2 */}
                        <div className="flex items-center gap-2.5">
                          <div className={cn(
                            "w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold leading-none shrink-0 transition-colors",
                            generationStep === 'body' 
                              ? "bg-indigo-600 text-white animate-pulse" 
                              : (generationStep === 'post' || generationStep === 'idle') 
                                ? "bg-emerald-500 text-white font-mono font-black"
                                : "bg-gray-150 text-gray-400 border border-gray-200"
                          )}>
                            {(generationStep === 'post' || generationStep === 'idle') ? '✓' : '2'}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className={cn(
                              "text-xs font-bold text-gray-700 truncate",
                              generationStep === 'body' && "text-indigo-600 font-extrabold"
                            )}>步骤二：名家金笔正文拟写</p>
                            <p className="text-[9px] text-gray-400 truncate">高度融合修订后的全套人设/大纲及写作规则</p>
                          </div>
                        </div>

                        {/* Step 3 */}
                        <div className="flex items-center gap-2.5">
                          <div className={cn(
                            "w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold leading-none shrink-0 transition-colors",
                            generationStep === 'post' 
                              ? "bg-indigo-600 text-white animate-pulse" 
                              : "bg-gray-150 text-gray-400 border border-gray-200"
                          )}>
                            3
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className={cn(
                              "text-xs font-bold text-gray-700 truncate",
                              generationStep === 'post' && "text-indigo-600 font-extrabold"
                            )}>步骤三：完篇后设定追溯与打分</p>
                            <p className="text-[9px] text-gray-400 truncate">追溯剧情实际成长事实，同步并重新评估打分</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                <div className="max-w-5xl md:max-w-6xl mx-auto min-h-full px-1 flex flex-col justify-between pb-12 gap-6">
                  <div className="flex-1">
                    <textarea
                      ref={editorTextareaRef}
                      style={{ fontSize: `${editorFontSize}px` }}
                      className="w-full min-h-[500px] p-6 md:p-8 bg-white border border-gray-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none resize-none shadow-sm font-serif leading-relaxed text-gray-800"
                      value={book.chapters[currentChapterIndex]?.content || ''}
                      onChange={e => handleBodyTextChange(e.target.value)}
                      onKeyDown={e => {
                        if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) {
                          e.preventDefault();
                          triggerUndo();
                        } else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y' || ((e.key === 'z' || e.key === 'Z') && e.shiftKey))) {
                          e.preventDefault();
                          triggerRedo();
                        }
                      }}
                      onPaste={() => {
                        if (book) pushToHistory(book);
                        lastTypingHistoryTimeRef.current = Date.now();
                      }}
                      placeholder="在这里开始写正文，或点击下方按钮由 AI 生成..."
                    />
                  </div>

                  {/* Dynamic Next Chapter Button */}
                  <div className="flex justify-center items-center pt-2">
                    <button
                      onClick={handleGoNextChapter}
                      className="flex items-center gap-2 px-8 py-3 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-extrabold text-sm rounded-2xl shadow-md transition-all cursor-pointer select-none"
                    >
                      <span>{currentChapterIndex < book.chapters.length - 1 ? '下一章' : '新建并前往下一章'}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Generate status indicator */}
              {isGenerating && (
                <div className="absolute bottom-6 right-6 z-10 pointer-events-none">
                  <div className="bg-indigo-600 text-white px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-2 shadow-xl animate-pulse">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>AI 智能创作中...</span>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Directory Sidebar */}
        <AnimatePresence>
          {isSidebarOpen && (
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              className="absolute inset-y-0 left-0 w-72 bg-white shadow-2xl z-30 border-r flex flex-col"
            >
              <div className="p-4 border-b flex justify-between items-center bg-gray-50/50">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-gray-800">章节目录</h3>
                  <button
                    onClick={() => {
                      const sidebarList = document.getElementById('chapter-directory-sidebar-list');
                      if (sidebarList) {
                        sidebarList.scrollTo({ top: sidebarList.scrollHeight, behavior: 'smooth' });
                      }
                    }}
                    className="flex items-center gap-1 px-2 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold rounded-lg transition-colors border border-indigo-200/60 cursor-pointer shadow-2xs"
                    title="跳转到最新一章的位置"
                  >
                    <ArrowDownToLine className="w-3 h-3" />
                    <span>置底</span>
                  </button>
                </div>
                <button onClick={() => setIsSidebarOpen(false)} className="p-1 hover:bg-gray-100 rounded-lg cursor-pointer">
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>
              <div id="chapter-directory-sidebar-list" className="p-2 space-y-1 overflow-y-auto flex-1">
                {book.chapters.map((ch, i) => (
                  <button
                    key={ch.id}
                    onClick={() => {
                      setCurrentChapterIndex(i);
                      setIsSidebarOpen(false);
                      setActiveTab('body');
                    }}
                    className={cn(
                      "w-full text-left p-3 rounded-xl text-sm transition-all flex items-center justify-between cursor-pointer",
                      currentChapterIndex === i ? "bg-indigo-50 text-indigo-700 font-bold border-l-4 border-indigo-600 pl-3.5" : "hover:bg-gray-50 text-gray-600"
                    )}
                  >
                    <span>{ch.title}</span>
                    <span className="text-[10px] text-gray-400 font-mono">{(ch.content || '').length}字</span>
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Prompt Editor Overlay */}
        <AnimatePresence>
          {isPromptEditorOpen && (
            <div className="absolute inset-0 bg-black/50 z-40 flex items-center justify-center p-6 backdrop-blur-[1px]">
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white w-full max-w-2xl rounded-3xl p-8 shadow-2xl overflow-hidden flex flex-col border border-gray-100"
              >
                <div className="flex justify-between items-center mb-6">
                  <div>
                    <h3 className="text-xl font-bold text-gray-800">写作预设提示词设置</h3>
                    <p className="text-sm text-gray-400">编辑点击「写作」时发送至 AI 助手的预设提示词（可长按「写作」按钮随时打开此弹窗）</p>
                  </div>
                  <button onClick={() => setIsPromptEditorOpen(false)} className="p-2 hover:bg-gray-100 rounded-full">
                    <X className="w-6 h-6 text-gray-400" />
                  </button>
                </div>
                <textarea
                  className="flex-1 w-full h-80 bg-gray-50 border border-gray-200 rounded-2xl p-4 font-mono text-xs leading-relaxed focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
                  value={(book.basePrompt && !book.basePrompt.includes('你是一个资深网络小说作家')) ? book.basePrompt : DEFAULT_WRITE_PRESET_PROMPT}
                  onChange={e => updateBook({ basePrompt: e.target.value })}
                />
                <div className="flex gap-4 mt-6">
                  <button 
                    onClick={() => {
                      updateBook({ basePrompt: DEFAULT_WRITE_PRESET_PROMPT });
                    }}
                    className="px-6 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    恢复默认
                  </button>
                  <button 
                    onClick={() => setIsPromptEditorOpen(false)}
                    className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 shadow-lg tracking-wide hover:shadow-indigo-100 cursor-pointer"
                  >
                    保存设置
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Continue Writing Prompt Editor Overlay */}
        <AnimatePresence>
          {isContinuePromptEditorOpen && (
            <div className="absolute inset-0 bg-black/50 z-40 flex items-center justify-center p-6 backdrop-blur-[1px]">
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white w-full max-w-2xl rounded-3xl p-8 shadow-2xl overflow-hidden flex flex-col border border-gray-100"
              >
                <div className="flex justify-between items-center mb-6">
                  <div>
                    <h3 className="text-xl font-bold text-gray-800">续写下一章的提示词设置</h3>
                    <p className="text-sm text-gray-400">设置并编辑续写下一章所使用的通用/全局提示词指导</p>
                  </div>
                  <button onClick={() => setIsContinuePromptEditorOpen(false)} className="p-2 hover:bg-gray-100 rounded-full">
                    <X className="w-6 h-6 text-gray-400" />
                  </button>
                </div>
                <textarea
                  className="flex-1 w-full h-80 bg-gray-50 border border-gray-200 rounded-2xl p-4 font-mono text-xs leading-relaxed focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
                  value={book.continuePrompt || ''}
                  onChange={e => updateBook({ continuePrompt: e.target.value })}
                  placeholder="请输入用于续写下一章的通用提示词指导..."
                />
                <div className="flex gap-4 mt-6">
                  <button 
                    onClick={() => {
                      updateBook({ 
                        continuePrompt: '你是一个网络小说续写大师。请根据小说现有的核心设定（宪章、大纲、主角、物品及前面章节正文内容），在不吃设定、保证人设和战力不崩坏的前提下，构思最新章节的详细单章大纲及后续高分正文，实现流畅、无缝的剧情续写过渡。' 
                      });
                    }}
                    className="px-6 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl transition-colors"
                  >
                    恢复默认
                  </button>
                  <button 
                    onClick={() => setIsContinuePromptEditorOpen(false)}
                    className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 shadow-lg tracking-wide hover:shadow-indigo-100"
                  >
                    保存设置
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Refine Custom Prompt Modal */}
        <AnimatePresence>
          {isRefineModalOpen && (
            <div className="absolute inset-0 bg-black/50 z-45 flex items-center justify-center p-6 backdrop-blur-[1px]">
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white w-full max-w-2xl rounded-3xl p-8 shadow-2xl overflow-hidden flex flex-col border border-gray-100 z-50 animate-in fade-in zoom-in-95 duration-150"
              >
                <div className="flex justify-between items-center mb-6">
                  <div>
                    <h3 className="text-xl font-bold text-gray-800">精修提示词模板设置</h3>
                    <p className="text-sm text-gray-400">设置并微调 9大指标至臻精修 的个性化提示词约束</p>
                  </div>
                  <button onClick={() => setIsRefineModalOpen(false)} className="p-2 hover:bg-gray-100 rounded-full">
                    <X className="w-6 h-6 text-gray-400" />
                  </button>
                </div>
                <textarea
                  className="flex-1 w-full h-80 bg-gray-50 border border-gray-200 rounded-2xl p-4 font-sans text-sm leading-relaxed focus:ring-2 focus:ring-indigo-500 outline-none resize-none text-gray-700"
                  value={refinePrompt}
                  onChange={e => setRefinePrompt(e.target.value)}
                  placeholder="请输入您的自定义精修提示词规则..."
                />
                <div className="flex gap-4 mt-6">
                  <button 
                    onClick={() => setRefinePrompt(DEFAULT_REFINE_PROMPT)}
                    className="px-6 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold transition-colors"
                  >
                    重置默认
                  </button>
                  <button 
                    onClick={() => setIsRefineModalOpen(false)}
                    className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 shadow-lg tracking-wide hover:shadow-indigo-100"
                  >
                    保存设置
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Resize Custom Prompt Modal */}
        <AnimatePresence>
          {isResizeModalOpen && (
            <div className="absolute inset-0 bg-black/50 z-45 flex items-center justify-center p-6 backdrop-blur-[1px]">
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white w-full max-w-2xl rounded-3xl p-8 shadow-2xl overflow-hidden flex flex-col border border-gray-100 z-50 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh]"
              >
                <div className="flex justify-between items-center mb-5 shrink-0">
                  <div>
                    <h3 className="text-xl font-bold text-gray-800">字数扩写与缩写提示词设置</h3>
                    <p className="text-sm text-gray-400">分别自定义由于字数不足 2200 字时的扩写策略，以及字数超 2500 字时的提纯缩写约束</p>
                  </div>
                  <button onClick={() => setIsResizeModalOpen(false)} className="p-2 hover:bg-gray-100 rounded-full">
                    <X className="w-6 h-6 text-gray-400" />
                  </button>
                </div>
                
                <div className="flex-1 overflow-y-auto space-y-4 pr-1 py-1">
                  <div>
                    <label className="block text-sm font-bold text-emerald-600 mb-1.5 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 block"></span>
                      字数不足扩写规则 (当前字数 &lt; 2200 字)
                    </label>
                    <textarea
                      className="w-full h-32 bg-gray-50 border border-gray-200 focus:border-indigo-300 focus:bg-white rounded-2xl p-4 font-sans text-sm leading-relaxed focus:ring-2 focus:ring-indigo-500 outline-none resize-none text-gray-700"
                      value={resizeExpandPrompt}
                      onChange={e => setResizeExpandPrompt(e.target.value)}
                      placeholder="请输入自定义的字数扩写提示词..."
                    />
                  </div>
                  
                  <div>
                    <label className="block text-sm font-bold text-blue-600 mb-1.5 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-500 block"></span>
                      字数超标缩写规则 (当前字数 &gt; 2500 字)
                    </label>
                    <textarea
                      className="w-full h-32 bg-gray-50 border border-gray-200 focus:border-indigo-300 focus:bg-white rounded-2xl p-4 font-sans text-sm leading-relaxed focus:ring-2 focus:ring-indigo-500 outline-none resize-none text-gray-700"
                      value={resizeShrinkPrompt}
                      onChange={e => setResizeShrinkPrompt(e.target.value)}
                      placeholder="请输入自定义的字数缩写提示词..."
                    />
                  </div>
                </div>

                <div className="flex gap-4 mt-6 shrink-0">
                  <button 
                    onClick={() => {
                      setResizeExpandPrompt(DEFAULT_EXPAND_PROMPT);
                      setResizeShrinkPrompt(DEFAULT_SHRINK_PROMPT);
                    }}
                    className="px-6 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold transition-colors"
                  >
                    全部重置默认
                  </button>
                  <button 
                    onClick={() => setIsResizeModalOpen(false)}
                    className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 shadow-lg tracking-wide hover:shadow-indigo-100"
                  >
                    保存设置
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Content Audit Custom Prompt Modal */}
        <AnimatePresence>
          {isAuditPromptModalOpen && (
            <div className="absolute inset-0 bg-black/50 z-45 flex items-center justify-center p-6 backdrop-blur-[1px]">
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white w-full max-w-2xl rounded-3xl p-6 sm:p-8 shadow-2xl overflow-hidden flex flex-col border border-gray-100 z-50 animate-in fade-in zoom-in-95 duration-150"
              >
                <div className="flex justify-between items-center mb-5 shrink-0">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shadow-xs">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-gray-850">本章内容审核提示词编辑</h3>
                      <p className="text-xs text-gray-400">审读时 AI 仅对照此审核提示词与本章正文进行审读修正，不掺杂外部背景干扰</p>
                    </div>
                  </div>
                  <button onClick={() => setIsAuditPromptModalOpen(false)} className="p-2 hover:bg-gray-100 rounded-full cursor-pointer transition-colors">
                    <X className="w-5 h-5 text-gray-400" />
                  </button>
                </div>
                
                <textarea
                  className="flex-1 w-full h-80 bg-gray-50 border border-gray-200 focus:border-emerald-400 focus:bg-white rounded-2xl p-4 font-sans text-xs leading-relaxed focus:ring-2 focus:ring-emerald-500/20 outline-none resize-none text-gray-700"
                  value={auditPrompt}
                  onChange={e => setAuditPrompt(e.target.value)}
                  placeholder="请输入您的自定义内容审核提示词规则..."
                />
                
                <div className="flex gap-4 mt-5 shrink-0">
                  <button 
                    onClick={() => setAuditPrompt(DEFAULT_AUDIT_PROMPT)}
                    className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                  >
                    重置默认提示词
                  </button>
                  <button 
                    onClick={() => setIsAuditPromptModalOpen(false)}
                    className="flex-1 py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 shadow-md tracking-wide transition-all cursor-pointer"
                  >
                    保存提示词
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Chapter Content Audit & Revision Interface Modal ("安") */}
        <AnimatePresence>
          {isAuditModalOpen && (
            <div className="absolute inset-0 bg-black/60 z-50 flex items-center justify-center p-3 sm:p-6 backdrop-blur-[2px]">
              <motion.div 
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white w-full max-w-4xl max-h-[92vh] rounded-3xl p-5 sm:p-7 shadow-2xl overflow-hidden flex flex-col border border-gray-150 animate-in fade-in zoom-in-95 duration-150"
              >
                {/* Header */}
                <div className="flex justify-between items-start mb-4 shrink-0 pb-3 border-b border-gray-100">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shadow-xs shrink-0 mt-0.5">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base sm:text-lg font-extrabold text-gray-850">第 {currentChapterIndex + 1} 章 · 内容审核与智能修正</h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          深度审读
                        </span>
                      </div>
                      <div className="mt-1">
                        {isAuditLoading ? (
                          <div className="flex items-center gap-1.5 text-xs text-amber-600 font-medium">
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            <span>AI 正在对照审核提示词排查本章问题并生成修改后正文...（未出完时退出不会改变原文）</span>
                          </div>
                        ) : isAuditFinished ? (
                          <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>修改后正文已生成完毕！点击「退出」将应用修改，若不想改变原文请点击「无修改退出」</span>
                          </div>
                        ) : (
                          <p className="text-xs text-gray-400">已就绪，可随时审阅问题或修正稿件</p>
                        )}
                      </div>
                    </div>
                  </div>

                  <button 
                    onClick={handleAuditExit}
                    className="p-1.5 hover:bg-gray-100 rounded-full cursor-pointer transition-colors text-gray-400 hover:text-gray-600"
                    title={isAuditFinished ? "退出并应用修改" : "退出"}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Main Content: Two Textareas (Problems and Revised Content) */}
                <div className="flex-1 overflow-y-auto space-y-4 pr-1 py-1 flex flex-col min-h-0">
                  {/* Box 1: 本章问题 */}
                  <div className="flex flex-col shrink-0">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-gray-750 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                        <span>本章问题分析与审读意见</span>
                      </label>
                      <span className="text-[11px] text-gray-400 font-mono">
                        {isAuditLoading ? '诊断中...' : `${auditProblems.length} 字意见`}
                      </span>
                    </div>
                    <textarea
                      className="w-full h-32 sm:h-36 bg-amber-50/30 border border-amber-200/70 focus:border-amber-400 focus:bg-white rounded-2xl p-3 text-xs leading-relaxed text-gray-800 outline-none resize-none font-sans"
                      value={auditProblems}
                      onChange={e => setAuditProblems(e.target.value)}
                      placeholder={isAuditLoading ? "AI 正在按照提示词逐条排查本章问题，请稍候..." : "审核发现的本章问题与修改建议..."}
                    />
                  </div>

                  {/* Box 2: 修改后正文 */}
                  <div className="flex-1 flex flex-col min-h-[220px]">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-gray-750 flex items-center gap-1.5">
                        <Edit3 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>修改后完整正文</span>
                      </label>
                      <div className="flex items-center gap-2 text-[11px] text-gray-500 font-mono">
                        <span>改后: <strong className="text-emerald-700">{auditRevisedContent.length}</strong> 字</span>
                        <span className="text-gray-300">|</span>
                        <span>原文: {book?.chapters[currentChapterIndex]?.content?.length || 0} 字</span>
                      </div>
                    </div>
                    <textarea
                      className="flex-1 w-full min-h-[200px] bg-gray-50 border border-gray-200 focus:border-emerald-400 focus:bg-white rounded-2xl p-3.5 text-xs leading-relaxed text-gray-800 outline-none resize-none font-sans"
                      value={auditRevisedContent}
                      onChange={e => setAuditRevisedContent(e.target.value)}
                      placeholder={isAuditLoading ? "AI 正在对照上述问题逐一修改并重构本章正文，请稍候..." : "对照问题修改后的本章完整正文..."}
                    />
                  </div>
                </div>

                {/* Footer Controls */}
                <div className="flex items-center justify-between pt-4 mt-2 border-t border-gray-150 shrink-0">
                  <div className="text-[11px] text-gray-400">
                    {isAuditFinished 
                      ? '提示：点击「退出」将以修改后正文覆盖本章（支持撤回）；点击「无修改退出」将丢弃修改保留原文。' 
                      : '提示：修改后正文出完前点击「退出」，原文不会受到任何修改。'}
                  </div>

                  <div className="flex items-center gap-3">
                    {/* 无修改退出按钮: 仅在修改后正文出完之后才显示，位于退出按钮左侧 */}
                    {isAuditFinished && (
                      <button
                        onClick={handleAuditExitWithoutChanges}
                        className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95 border border-gray-200"
                        title="放弃修改，原文保持不变并退出"
                      >
                        无修改退出
                      </button>
                    )}

                    {/* 退出按钮 */}
                    <button
                      onClick={handleAuditExit}
                      className={cn(
                        "px-5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-95",
                        isAuditFinished
                          ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-200"
                          : "bg-gray-200 hover:bg-gray-300 text-gray-700"
                      )}
                      title={isAuditFinished ? "退出并应用修改后正文" : "退出审核（原文不变）"}
                    >
                      退出
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Author Statement Editor Modal Overlay */}
        <AnimatePresence>
          {activeAuthorStatementEditor && (
            <div className="absolute inset-0 bg-black/60 z-50 flex items-center justify-center p-6 backdrop-blur-md">
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white w-full max-w-xl rounded-3xl p-6.5 shadow-2xl overflow-hidden flex flex-col border border-gray-150 animate-in fade-in zoom-in-95 duration-150 z-50 transform"
              >
                <div className="flex justify-between items-center mb-4.5">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-amber-50 flex items-center justify-center text-amber-600">
                      <Pin className="w-4 h-4 animate-bounce" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-gray-800">编辑「{activeAuthorStatementEditor.title}」作者绝对声明</h3>
                      <p className="text-[10px] text-gray-400 mt-0.5">立下绝对限制，此内容 AI 绝无权限篡改</p>
                    </div>
                  </div>
                  <button 
                    onClick={() => setActiveAuthorStatementEditor(null)} 
                    className="p-1.5 hover:bg-slate-50 transition-colors rounded-full text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="bg-amber-50/55 rounded-2xl p-4 border border-amber-100 text-xs text-amber-900 leading-relaxed mb-4.5">
                  <p className="font-extrabold flex items-center gap-1 text-amber-800 mb-1">
                    <span>💡 作者硬指标与格式规范限制：</span>
                  </p>
                  <span>
                    在此栏目输入的要求（如：不可篡改林然基本设定、林然拾荒者等级只能在第10章后升级、保留特定格式等），AI 在生成、扩写/缩写、精修任何与该栏目相关的部分时，会以极其优先的权重予以执行，且<strong>AI 绝对无法改写此处的内容</strong>。
                  </span>
                </div>

                <textarea
                  className="w-full h-52 p-4 bg-slate-50 border border-slate-200 focus:border-indigo-500 focus:bg-white rounded-2xl font-mono text-xs leading-relaxed focus:ring-2 focus:ring-indigo-150 outline-none resize-none text-gray-700 transition-all"
                  value={activeAuthorStatementEditor.currentStatement}
                  onChange={e => setActiveAuthorStatementEditor({
                    ...activeAuthorStatementEditor,
                    currentStatement: e.target.value
                  })}
                  placeholder="请输入您的约束提示词，例如：&#10;1. 请按照已有基本信息和属性面板格式进行修改，不可增加属性栏目，不可减少属性栏目。&#10;2. 除非有重大战斗更新，否则林然当前的属性面板基础属性切勿随意浮动微调。"
                />

                <div className="flex gap-3 mt-5 shrink-0 justify-end">
                  <button 
                    onClick={() => {
                      setActiveAuthorStatementEditor({
                        ...activeAuthorStatementEditor,
                        currentStatement: ''
                      });
                    }}
                    className="px-4 py-2 hover:bg-slate-50 border border-slate-200 text-slate-500 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    清空内容
                  </button>
                  
                  <button 
                    onClick={() => setActiveAuthorStatementEditor(null)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    取消
                  </button>

                  <button 
                    onClick={() => {
                      if (!book) return;
                      const { type, characterId, itemId, currentStatement } = activeAuthorStatementEditor;
                      
                      if (type === 'constitution') {
                        updateBook({ constitutionAuthorStatement: currentStatement });
                      } else if (type === 'fullOutline') {
                        updateBook({ fullOutlineAuthorStatement: currentStatement });
                      } else if (type === 'character' && characterId) {
                        const updated = (book.characters || []).map(char => {
                          if (char.id === characterId) {
                            return { ...char, authorStatement: currentStatement };
                          }
                          return char;
                        });
                        updateBook({ characters: updated });
                      } else if (type === 'item' && itemId) {
                        const updated = (book.items || []).map(it => {
                          if (it.id === itemId) {
                            return { ...it, authorStatement: currentStatement };
                          }
                          return it;
                        });
                        updateBook({ items: updated });
                      }
                      
                      setActiveAuthorStatementEditor(null);
                    }}
                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black rounded-xl transition-colors shadow-md hover:shadow-indigo-100"
                  >
                    保存并应用声明
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </main>

      {/* Continuation Review Overlay Drawer */}
      <AnimatePresence>
        {showReviewPanel && reviewChapter && (
          <div className="fixed inset-0 z-50 flex justify-end">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-xs"
              onClick={handleReviewCancel}
            />

            {/* Slide Drawer Content */}
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="relative w-full sm:max-w-2xl md:max-w-3xl h-full bg-white flex flex-col shadow-2xl overflow-hidden z-25"
            >
              {/* Header */}
              <div className="h-16 border-b flex items-center justify-between px-6 bg-gradient-to-r from-indigo-50 to-white">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setShowModelModal(true)}
                    className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium shadow-sm transition-all text-indigo-600 hover:bg-indigo-50 hover:border-indigo-150 active:scale-95 cursor-pointer"
                    title="配置与切换 AI 写作模型"
                  >
                    <Cpu className="w-4 h-4 text-indigo-600" />
                    模型
                  </button>
                  <div className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <h3 className="font-sans font-extrabold text-gray-900 tracking-tight text-lg">
                    金牌 AI 写作助理：第 {reviewChapter.targetChapterOrder} 章审读初稿
                  </h3>
                </div>
                <button
                  onClick={handleReviewCancel}
                  className="p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 rounded-xl transition-all active:scale-90 cursor-pointer flex items-center justify-center border border-gray-100 shadow-sm"
                  title="关闭审读（取消本次续写的所有更改）"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Main scrollable body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-gray-50">
                {/* AI Self-Check Diagnosis Section */}
                <div className="bg-gradient-to-br from-indigo-950 to-slate-900 text-white rounded-2xl p-5 shadow-lg relative overflow-hidden ring-1 ring-white/10">
                  <div className="relative z-10">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs tracking-widest font-mono text-indigo-300 bg-indigo-500/20 px-2.5 py-1 rounded-full">
                        AI TOTAL RETROSPECTION DIAL
                      </span>
                      <span className={cn(
                        "px-3 py-1 rounded-full font-sans text-xs font-black uppercase tracking-wider shadow-sm",
                        reviewChapter.selfCheckPassed 
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30" 
                          : "bg-amber-500/20 text-amber-350 border border-amber-500/30"
                      )}>
                        {reviewChapter.selfCheckPassed ? "● 自检通过" : "● 自检微调后放行"}
                      </span>
                    </div>
                    <h4 className="font-sans text-sm font-semibold text-white/90 mb-2">阅文总编辑审读报告：</h4>
                    <p className="text-xs text-indigo-100 leading-relaxed bg-black/30 p-3 rounded-xl border border-white/5 font-sans whitespace-pre-wrap">
                      {reviewChapter.selfCheckReason || "报告提取中。该章节经历严格对照自检，战力体系未见违和，情感递进流畅！"}
                    </p>

                    {/* Display detail thoughts log */}
                    {reviewChapter.thoughtsLog && (
                      <details className="mt-3 group">
                        <summary className="text-xs text-indigo-300 hover:text-indigo-200 cursor-pointer select-none font-bold outline-none flex items-center gap-1.5">
                          <span className="transition-transform group-open:rotate-90">▶</span> 查看 AI 思考自纠日志 (Reflection Progress)
                        </summary>
                        <pre className="mt-2 text-[10px] font-mono text-indigo-200/80 bg-black/40 p-3 rounded-lg max-h-40 overflow-y-auto whitespace-pre-wrap leading-relaxed border border-white/5">
                          {reviewChapter.thoughtsLog}
                        </pre>
                      </details>
                    )}
                  </div>
                  {/* Abstract radial gradient */}
                  <div className="absolute -right-10 -bottom-10 w-40 h-40 bg-indigo-500/10 blur-3xl pointer-events-none rounded-full" />
                </div>

                {/* Generated Chapter Title Card */}
                <div className="bg-white border border-gray-150 rounded-2xl p-5 shadow-xs space-y-4">
                  <div>
                    <span className="text-xs font-mono text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-full font-bold">
                      第 {reviewChapter.targetChapterOrder} 章标题 
                    </span>
                    <h4 className="text-xl font-sans font-bold text-gray-900 mt-2">
                      {reviewChapter.title}
                    </h4>
                  </div>

                  {/* Chapter Outline */}
                  <div className="pt-3 border-t border-gray-100">
                    <span className="text-xs font-mono text-gray-500 bg-gray-100 px-2.5 py-1 rounded-full font-bold">
                      本章大纲规划
                    </span>
                    <p className="text-sm text-gray-600 mt-2 bg-gray-50/50 p-3.5 rounded-xl border border-dashed border-gray-200 leading-relaxed">
                      {reviewChapter.outline || "本章大纲尚未提取。"}
                    </p>
                  </div>

                  {/* Chapter Content (The big prose) */}
                  <div className="pt-4 border-t border-gray-100">
                    <span className="text-xs font-mono text-gray-500 bg-gray-100 px-2.5 py-1 rounded-full font-bold">
                      高质量正文（共计 {reviewChapter.content?.length || 0} 字）
                    </span>
                    <div className="mt-3 text-gray-800 text-sm leading-8 font-sans bg-gray-50 p-4 rounded-xl border border-gray-100 whitespace-pre-wrap select-text selection:bg-indigo-100 max-h-[350px] overflow-y-auto">
                      {reviewChapter.content || "正文撰写中..."}
                    </div>
                  </div>
                </div>
              </div>

              {/* Suggestion Text Box Panel / Bottom Sheet actions */}
              <div className="border-t bg-slate-50 p-5 space-y-4 shadow-[0_-4px_16px_rgba(0,0,0,0.03)] selection:bg-indigo-100">
                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-gray-700 block flex items-center justify-between">
                    <span>💡 觉得不满意？在此输入您的高见（打回重构时最优先遵循）：</span>
                    <span className="text-[10px] font-mono text-gray-400">支持具体桥段/修辞建议</span>
                  </label>
                  <textarea
                    value={userSuggestion}
                    onChange={(e) => setUserSuggestion(e.target.value)}
                    disabled={isReviewSubmitting}
                    className="w-full h-20 text-xs text-gray-800 placeholder-gray-400 bg-white border border-gray-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 resize-none transition-all shadow-inner"
                    placeholder="例：‘太白开水了，增加更多的冲突和打脸剧情，突出林凡获得法宝后的不凡气势。’ 或 ‘把结尾改成林凡收到一封密信，为下一章做铺垫。’"
                  />
                </div>

                {/* Actions pair */}
                <div className="flex items-center gap-3">
                  <button
                    onClick={handleReviewReject}
                    disabled={isReviewSubmitting}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1.5 py-3 rounded-xl text-xs font-black border transition-all active:scale-95 shadow-sm disabled:opacity-50",
                      "bg-white border-amber-200 text-amber-700 hover:bg-amber-50 active:bg-amber-100 shadow-amber-50"
                    )}
                  >
                    {isReviewSubmitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                    ) : null}
                    {isReviewSubmitting ? "AI正在重构大纲与正文..." : "❌ 质量达不到要求（打回重制）"}
                  </button>

                  <button
                    onClick={handleReviewApprove}
                    disabled={isReviewSubmitting}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1.5 py-3 rounded-xl text-xs font-black text-white transition-all active:scale-95 shadow-md disabled:opacity-50",
                      "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-100"
                    )}
                  >
                    👍 绝佳通过，落盘并继续
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Custom Cancel Confirmation Modal */}
      <AnimatePresence>
        {showCancelConfirmModal && (
          <div className="fixed inset-0 flex items-center justify-center p-4 z-[110]">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowCancelConfirmModal(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110]"
            />

            {/* Modal Box */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              className="relative bg-white rounded-3xl shadow-2xl border border-gray-100 w-full max-w-md z-[120] p-6 text-center space-y-5"
            >
              {/* Alert Icon Header */}
              <div className="mx-auto w-12 h-12 bg-red-50 rounded-2xl flex items-center justify-center text-red-500 shadow-inner">
                <X className="w-6 h-6 stroke-[3]" />
              </div>

              {/* Title & Body */}
              <div className="space-y-2">
                <h3 className="text-lg font-extrabold text-gray-900 tracking-tight font-sans">
                  确认关闭审读并放弃本次续写？
                </h3>
                <p className="text-xs text-gray-500 leading-relaxed font-sans">
                  未通过并采纳的内容将被丢弃，且本次续写流程对大纲、规则、卡片等进行的所有临时更改都将全部撤销，返回至续写前的原始状态。
                </p>
              </div>

              {/* Actions Grid */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  onClick={() => setShowCancelConfirmModal(false)}
                  className="py-2.5 px-4 bg-gray-100 hover:bg-gray-205 text-gray-700 font-bold rounded-xl text-xs transition-all active:scale-95 cursor-pointer border border-gray-200"
                >
                  继续保留审读
                </button>
                <button
                  onClick={handleReviewCancelConfirm}
                  className="py-2.5 px-4 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs transition-all active:scale-95 cursor-pointer shadow-md shadow-red-200"
                >
                  确认关闭并撤销
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Assistant Overlay */}
      <AssistantOverlay 
        isOpen={isAssistantOpen} 
        onClose={() => setIsAssistantOpen(false)} 
        book={book} 
        currentIndex={currentChapterIndex} 
        onUpdate={(updates) => {
          if (!book) return;
          const mergedLore = mergeLoreUpdates(updates, book);
          updateBook({
            ...updates,
            ...mergedLore
          }, true);
        }} 
        pendingPrompt={assistantPendingPrompt}
        onClearPendingPrompt={() => setAssistantPendingPrompt(null)}
      />

      {/* AI Model Management Modal in Editor */}
      <AnimatePresence>
        {showModelModal && (
          <div className="fixed inset-0 flex items-center justify-center p-4 z-[90]">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowModelModal(false)}
              className="fixed inset-0 bg-black/30 backdrop-blur-[2px] z-[90]"
            />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="relative bg-white rounded-3xl shadow-2xl border border-gray-100 w-full max-w-xl max-h-[85vh] overflow-y-auto z-[100] p-6 sm:p-8 flex flex-col gap-6"
            >
              {/* Header */}
              <div className="flex justify-between items-start border-b pb-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                    <Cpu className="w-5 h-5 text-indigo-600" />
                    AI 写作模型配置中心
                  </h3>
                  <p className="text-xs text-gray-400 mt-1">
                    自如切换模型，导入您独特保持全套设定相契合的 API keys 秘钥。
                  </p>
                </div>
                <button 
                  onClick={() => setShowModelModal(false)} 
                  className="p-1 px-2.5 rounded-full hover:bg-gray-100 text-gray-400 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {modelSuccessMsg && (
                <div className="flex items-center gap-2 p-2.5 px-3.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-2xl text-xs font-bold animate-in fade-in duration-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{modelSuccessMsg}</span>
                </div>
              )}
              {modelErrorMsg && (
                <div className="flex items-center gap-2 p-2.5 px-3.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl text-xs font-bold animate-in fade-in duration-200">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{modelErrorMsg}</span>
                </div>
              )}

              {/* Existing Models List */}
              <div>
                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2.5 flex justify-between items-center">
                  <span className="flex items-center gap-1.5">
                    <span>选择目前激活使用的模型</span>
                    <span className="text-[10px] text-gray-400 font-normal normal-case">（点击卡片立即切换，点击编辑修改配置）</span>
                  </span>
                  <button 
                    onClick={() => {
                      setCustomModels(prev => {
                        const updated = prev.map(m => {
                          if (m.id === 'gemini-3.5-flash') {
                            return { ...m, remainingTokens: 20 };
                          }
                          return m;
                        });
                        safeLocalStorageSet('novelist_custom_models', JSON.stringify(updated));
                        return updated;
                      });
                      setModelSuccessMsg("系统内置 Gemini-3.5-flash 的今日免费额度已充值/重置至 20 次请求！");
                      setTimeout(() => setModelSuccessMsg(null), 3000);
                    }}
                    className="text-[10px] text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded-full font-semibold transition-all cursor-pointer"
                  >
                    ⚡ 重置系统内置额度
                  </button>
                </h4>
                
                <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                  {customModels.map((m) => {
                    const isActive = activeModelId === m.id;
                    const isEditing = editingModelId === m.id;
                    const canDelete = m.id !== 'gemini-3.5-flash' || customModels.length > 1;

                    return (
                      <div 
                        key={m.id}
                        onClick={() => handleSelectActiveModel(m)}
                        title={isActive ? "当前已激活模型" : "点击切换使用该模型"}
                        className={cn(
                          "flex items-center justify-between p-3.5 rounded-2xl border transition-all cursor-pointer select-none relative group",
                          isEditing
                            ? "border-amber-500 bg-amber-50/40 ring-2 ring-amber-500/20"
                            : isActive 
                            ? "border-indigo-600 bg-indigo-50/30 ring-2 ring-indigo-600/10"
                            : "border-gray-200 hover:border-gray-300 bg-white"
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1 mr-2">
                          <div className={cn(
                            "w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs uppercase shrink-0",
                            m.provider === 'gemini' ? "bg-amber-50 text-amber-600" :
                            m.provider === 'deepseek' ? "bg-blue-50 text-blue-600 font-extrabold" :
                            m.provider === 'custom' ? "bg-purple-50 text-purple-600" : "bg-emerald-50 text-emerald-600"
                          )}>
                            {m.provider ? m.provider.slice(0, 2) : 'GM'}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-gray-700 flex items-center gap-1.5 flex-wrap">
                              <span className="truncate">{m.name}</span>
                              {m.id === 'gemini-3.5-flash' && (
                                <span className="text-[10px] font-normal text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 shrink-0">
                                  内置
                                </span>
                              )}
                              {isActive && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0 shadow-xs border text-indigo-700 bg-indigo-100/80 border-indigo-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 animate-pulse" />
                                  当前激活使用中
                                </span>
                              )}
                              {isEditing && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full shrink-0">
                                  <Edit3 className="w-3 h-3 text-amber-700" />
                                  编辑中
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-gray-400 mt-0.5 truncate">
                              {m.modelName || '未知模型'} {m.baseUrl ? `(${m.baseUrl})` : ''}
                            </div>
                          </div>
                        </div>

                        <div 
                          className="flex items-center gap-2 shrink-0" 
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectActiveModel(m);
                            }}
                            className={cn(
                              "flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-95",
                              isActive
                                ? "text-white bg-indigo-600 hover:bg-indigo-700 border border-indigo-600 ring-2 ring-indigo-200"
                                : "text-indigo-600 hover:text-white bg-indigo-50 hover:bg-indigo-600 border border-indigo-200"
                            )}
                            title={isActive ? `当前正在使用模型《${m.name}》` : `点击切换使用模型《${m.name}》`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>使用</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startEditModel(m);
                            }}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-gray-700 hover:text-indigo-600 bg-gray-50 hover:bg-indigo-50 border border-gray-200 hover:border-indigo-200 transition-all cursor-pointer shadow-xs active:scale-95"
                            title={`点击进入编辑模型《${m.name}》配置`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>编辑</span>
                          </button>

                          {canDelete && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteModel(m.id, m.name);
                              }}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-rose-600 hover:text-white bg-rose-50 hover:bg-rose-600 border border-rose-200 transition-all cursor-pointer shadow-xs active:scale-95"
                              title={`删除模型《${m.name}》`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>删除</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Add / Edit Model Form */}
              <div id="editor-model-form-section" className="border-t pt-4 scroll-mt-4">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                    {editingModelId ? (
                      <>
                        <Edit3 className="w-4 h-4 text-indigo-600" />
                        <span>重新编辑模型配置《{newModelName || '模型'}》</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5 text-gray-500" />
                        <span>配置并添加自选模型通道</span>
                      </>
                    )}
                  </h4>
                  {editingModelId && (
                    <button
                      type="button"
                      onClick={cancelEditModel}
                      className="text-xs text-gray-500 hover:text-gray-800 bg-gray-100 hover:bg-gray-200 px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      取消重新编辑
                    </button>
                  )}
                </div>

                {editingModelId && (
                  <div className="mb-3 p-2.5 bg-indigo-50/70 border border-indigo-200 rounded-xl text-xs text-indigo-800 flex items-center gap-2">
                    <Edit3 className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>您正在重新编辑模型<strong>《{newModelName}》</strong>的配置参数，修改完成后请点击下方「保存修改」生效。</span>
                  </div>
                )}

                <div className="space-y-3 bg-gray-50/50 p-4 rounded-2xl border border-gray-100">
                  {/* Provider Choice */}
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">接口通道/运营商类型</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setNewModelProvider('deepseek');
                          setNewModelIdentifier('deepseek-chat');
                          setNewModelName('DeepSeek 官方通道');
                          setNewModelBaseUrl('https://api.deepseek.com');
                        }}
                        className={cn(
                          "py-1.5 px-2 rounded-xl border text-xs font-bold transition-all text-center cursor-pointer",
                          newModelProvider === 'deepseek' 
                            ? "border-blue-600 bg-blue-50 text-blue-700 font-extrabold"
                            : "border-gray-200 hover:bg-white text-gray-500"
                        )}
                      >
                        DeepSeek 官方通道
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNewModelProvider('openai');
                          setNewModelIdentifier('gpt-4o-mini');
                          setNewModelName('OpenAI 兼容通道');
                          setNewModelBaseUrl('https://api.openai.com/v1');
                        }}
                        className={cn(
                          "py-1.5 px-2 rounded-xl border text-xs font-bold transition-all text-center cursor-pointer",
                          newModelProvider === 'openai' 
                            ? "border-emerald-600 bg-emerald-50 text-emerald-700 font-extrabold"
                            : "border-gray-200 hover:bg-white text-gray-500"
                        )}
                      >
                        OpenAI 兼容易构通道
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNewModelProvider('gemini');
                          setNewModelIdentifier('gemini-2.5-flash');
                          setNewModelName('Gemini 官方原生');
                          setNewModelBaseUrl('');
                        }}
                        className={cn(
                          "py-1.5 px-2 rounded-xl border text-xs font-bold transition-all text-center cursor-pointer",
                          newModelProvider === 'gemini' 
                            ? "border-amber-600 bg-amber-50 text-amber-700 font-extrabold"
                            : "border-gray-200 hover:bg-white text-gray-500"
                        )}
                      >
                        Gemini 官方原生通道
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNewModelProvider('custom');
                          setNewModelIdentifier('moonshot-v1-8k');
                          setNewModelName('其他自选/多模型中转通道');
                          setNewModelBaseUrl('');
                        }}
                        className={cn(
                          "py-1.5 px-2 rounded-xl border text-xs font-bold transition-all text-center cursor-pointer",
                          newModelProvider === 'custom' 
                            ? "border-purple-600 bg-purple-50 text-purple-700 font-extrabold"
                            : "border-gray-200 hover:bg-white text-gray-500"
                        )}
                      >
                        其他自定义易构通道
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {/* Custom Title */}
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1 block">模型别名 (UI显示)</label>
                      <input 
                        type="text"
                        value={newModelName}
                        onChange={e => setNewModelName(e.target.value)}
                        className="w-full text-xs rounded-xl border bg-white border-gray-200 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 transition-all text-gray-700 font-semibold"
                        placeholder="e.g. 自用无限通道"
                      />
                    </div>

                    {/* Model Identifier */}
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1 block">模型标识名 identifier</label>
                      <input 
                        type="text"
                        value={newModelIdentifier}
                        onChange={e => setNewModelIdentifier(e.target.value)}
                        className="w-full text-xs rounded-xl border bg-white border-gray-200 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 transition-all font-mono text-gray-650"
                        placeholder="e.g. deepseek-chat, gpt-4o 或 gemini-2.5-pro"
                      />
                    </div>
                  </div>

                  {/* API Key */}
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">API Key 授权密钥 (密钥)</label>
                    <input 
                      type="password"
                      value={newModelApiKey}
                      onChange={e => setNewModelApiKey(e.target.value)}
                      autoComplete="new-password"
                      spellCheck={false}
                      className="w-full text-xs rounded-xl border bg-white border-gray-200 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 transition-all font-mono text-gray-700"
                      placeholder="输入 API Key，我们将极力保护其本地隐私安全..."
                    />
                    {newModelApiKey && /[^\x00-\x7F]/.test(newModelApiKey) && (
                      <p className="text-[10px] text-red-500 mt-1 font-semibold">
                        ⚠️ 警告：检测到中文字符或非 ASC-II 码字符，请确保非浏览器自动填充密码或中文空格！
                      </p>
                    )}
                  </div>

                  {/* Base URL (Optional) */}
                  {newModelProvider !== 'gemini' && (
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">自定义接口中转地址 Base URL (可填代理网关/选填)</label>
                      <input 
                        type="text"
                        value={newModelBaseUrl}
                        onChange={e => setNewModelBaseUrl(e.target.value)}
                        className="w-full text-xs rounded-xl border bg-white border-gray-200 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 transition-all font-mono text-gray-650"
                        placeholder={
                          newModelProvider === 'deepseek'
                            ? "e.g. https://api.deepseek.com (留空则默认官方站)"
                            : newModelProvider === 'custom'
                            ? "e.g. https://api.siliconflow.cn/v1 (输入中转接口地址)"
                            : "e.g. https://api.openai-sub.com/v1 (留空则默认官方站)"
                        }
                      />
                    </div>
                  )}

                  {/* Simulated remaining tokens */}
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">设置初始可用 Token 额度数</label>
                    <input 
                      type="number"
                      value={newModelRemainingTokens}
                      onChange={e => setNewModelRemainingTokens(Number(e.target.value))}
                      className="w-full text-xs rounded-xl border bg-white border-gray-200 px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500/15 focus:border-indigo-500 transition-all font-mono text-gray-650"
                      placeholder="e.g. 1000000"
                    />
                  </div>

                  {/* Action Buttons: Add vs Save Modification */}
                  <div className="pt-2 flex justify-end gap-2">
                    {editingModelId ? (
                      <>
                        <button
                          type="button"
                          onClick={cancelEditModel}
                          className="px-4 py-2 bg-gray-100 text-gray-650 rounded-xl text-xs font-bold hover:bg-gray-200 transition-all cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveEditedModel}
                          className="px-6 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 shadow-sm active:scale-95 transition-all text-center flex items-center gap-1.5 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          保存修改
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={handleAddModel}
                        className="px-6 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 shadow-sm active:scale-95 transition-all text-center flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        添加新通道
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Outline long-press insertion modal */}
      <AnimatePresence>
        {insertModal && insertModal.isOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-lg shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[85vh]"
            >
              <div className="flex justify-between items-center border-b pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <Plus className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">选择新增插入位置</h3>
                    <p className="text-[10px] text-gray-400 font-medium">长按触发定位插入，后续章节/卷/分段名称自动递延</p>
                  </div>
                </div>
                <button 
                  onClick={() => setInsertModal(null)}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto pr-1 space-y-2 py-2">
                {(() => {
                  if (!book) return null;
                  const { type, activeVolumeId } = insertModal;
                  let itemsList: any[] = [];
                  let itemTypeName = '';
                  
                  if (type === 'grand') {
                    itemsList = book.grandOutlines || [];
                    itemTypeName = '总纲';
                  } else if (type === 'macro') {
                    itemsList = book.macroOutlines || [];
                    itemTypeName = '大纲';
                  } else if (type === 'volume') {
                    itemsList = book.volumes || [];
                    itemTypeName = '卷';
                  } else if (type === 'segment') {
                    itemsList = (book.volumeSegments || []).filter(vs => vs.volumeId === activeVolumeId);
                    itemTypeName = '分段';
                  } else if (type === 'chapter') {
                    itemsList = book.chapters || [];
                    itemTypeName = '章';
                  }

                  const totalOptionsCount = itemsList.length + 1;

                  return (
                    <div className="space-y-2.5">
                      {Array.from({ length: totalOptionsCount }).map((_, idx) => {
                        let text = '';
                        let isInsertInMiddle = idx > 0 && idx < totalOptionsCount - 1;
                        
                        if (idx === 0) {
                          text = `在最前部插入（成为第 1 ${itemTypeName}）`;
                        } else if (idx === totalOptionsCount - 1) {
                          text = `在最后部插入（成为最后 1 ${itemTypeName}）`;
                        } else {
                          const prevTitle = itemsList[idx - 1]?.title || `第${idx}${itemTypeName}`;
                          const nextTitle = itemsList[idx]?.title || `第${idx + 1}${itemTypeName}`;
                          text = `在 [ ${prevTitle} ] 与 [ ${nextTitle} ] 之间插入`;
                        }

                        return (
                          <button
                            key={idx}
                            onClick={() => handleInsertOutlineItem(idx)}
                            className={cn(
                              "w-full text-left p-3 rounded-2xl border text-xs font-semibold transition-all flex items-center justify-between cursor-pointer group",
                              isInsertInMiddle
                                ? "bg-indigo-50/20 hover:bg-indigo-50 border-indigo-100/50 hover:border-indigo-200 text-indigo-900"
                                : "bg-gray-50 hover:bg-gray-100 border-gray-150 hover:border-gray-250 text-gray-700"
                            )}
                          >
                            <span className="truncate pr-3">{text}</span>
                            <span className="text-[10px] bg-white border border-gray-100 group-hover:border-indigo-200 group-hover:text-indigo-600 px-2.5 py-1 rounded-xl text-gray-400 shrink-0 font-extrabold transition-colors">
                              选择插入
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              <div className="flex gap-2 border-t pt-3 mt-1 justify-end">
                <button 
                  onClick={() => setInsertModal(null)}
                  className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2 rounded-xl border hover:bg-gray-100 transition-colors cursor-pointer border-gray-150"
                >
                  取消
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Chapter Outline Reference Format Settings Modal */}
      <AnimatePresence>
        {isOutlineFormatModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[110] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[85vh]"
            >
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <Settings className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">配置单章大纲（章纲）参考格式</h3>
                    <p className="text-[10px] text-gray-400 font-medium">定制大纲智能创作输出的内容排版和结构模板</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsOutlineFormatModalOpen(false)}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto pr-1 space-y-3 py-2 text-left">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-gray-600">自定义大纲参考格式：</label>
                  <p className="text-[10.5px] text-gray-400 leading-normal">
                    AI 在一键创作章纲时将严格遵循此格式。你可以添加本章看点、矛盾冲突、反转、详细字数分镜、起承转合等结构。
                  </p>
                </div>

                <textarea
                  className="w-full h-80 p-4 bg-gray-50 focus:bg-white border border-gray-150 focus:border-indigo-250 focus:ring-2 focus:ring-indigo-100 rounded-xl text-xs font-mono leading-relaxed outline-none transition-all resize-y text-gray-700"
                  value={tempReferenceFormat}
                  onChange={e => setTempReferenceFormat(e.target.value)}
                  placeholder="请输入您的自定义大纲格式模板..."
                />

                <div className="flex justify-between items-center">
                  <button
                    onClick={() => setTempReferenceFormat(DEFAULT_CHAPTER_OUTLINE_REFERENCE_FORMAT)}
                    className="text-[11px] text-indigo-600 hover:text-indigo-800 hover:underline bg-transparent border-0 cursor-pointer font-bold"
                  >
                    恢复系统默认格式
                  </button>
                  <span className="text-[10px] text-gray-400">支持自由定制 Markdown 与任意排版结构</span>
                </div>
              </div>

              <div className="flex gap-2 border-t pt-3 mt-1 justify-end">
                <button 
                  onClick={() => setIsOutlineFormatModalOpen(false)}
                  className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2 rounded-xl border hover:bg-gray-100 transition-colors cursor-pointer border-gray-150"
                >
                  取消
                </button>
                <button 
                  onClick={() => {
                    updateBook({ chapterOutlineReferenceFormat: tempReferenceFormat });
                    setIsOutlineFormatModalOpen(false);
                  }}
                  className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-4 py-2 rounded-xl border-0 transition-colors cursor-pointer shadow-sm"
                >
                  保存配置
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Batch Import Chapter Outlines Modal */}
      <AnimatePresence>
        {isImportChapterOutlineModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[110] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[85vh]"
            >
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <Upload className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">批量导入单章大纲 (章纲)</h3>
                    <p className="text-[10px] text-gray-400 font-medium">按章节“第一章”或“第1章”格式提取大纲，如有相同章节将以导入为准更新覆盖</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsImportChapterOutlineModalOpen(false)}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto pr-1 space-y-3 py-2 text-left">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-gray-600">请粘贴已编辑好的章纲文本：</label>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setImportChapterOutlineText(STANDARD_IMPORT_OUTLINE_DEMO_TEXT)}
                      className="text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/60 px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                    >
                      <Sparkles className="w-3 h-3 text-emerald-600" />
                      载入范例文本
                    </button>
                    <button
                      onClick={() => setIsImportDocExampleModalOpen(true)}
                      className="text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/60 px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                    >
                      <FileText className="w-3 h-3 text-indigo-600" />
                      导入示范文档
                    </button>
                  </div>
                </div>

                <textarea
                  className="w-full h-80 p-4 bg-gray-50 focus:bg-white border border-gray-150 focus:border-indigo-250 focus:ring-2 focus:ring-indigo-100 rounded-xl text-xs font-sans leading-relaxed outline-none transition-all resize-y text-gray-700"
                  value={importChapterOutlineText}
                  onChange={e => setImportChapterOutlineText(e.target.value)}
                  placeholder={`示例输入格式：\n\nxxx（前言或说明，将被自动忽略）\n第一章 初始之地\n这里是第一章的大纲内容...\n\n第二章 遭遇危机\n这里是第二章的大纲内容...\n\n第3章 转机到来\n这里是第三章的大纲内容...`}
                />

                <div className="flex justify-between items-center px-1 text-[11px] text-gray-400">
                  <span>💡 提示：系统支持标准或无校验各种章节格式，无章节标志时按段落自动分章</span>
                  <span>已输入 {importChapterOutlineText.length} 字</span>
                </div>
              </div>

              <div className="flex gap-2 border-t pt-3 mt-1 justify-end">
                <button 
                  onClick={() => setIsImportChapterOutlineModalOpen(false)}
                  className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2 rounded-xl border hover:bg-gray-100 transition-colors cursor-pointer border-gray-150"
                >
                  取消
                </button>
                <button 
                  onClick={handleExecuteImportChapterOutlines}
                  className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-5 py-2 rounded-xl border-0 transition-colors cursor-pointer shadow-sm flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  确定导入
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 智能生成章节标题弹窗 (识别并生成未命名章节) */}
      <AnimatePresence>
        {isGenerateTitlesModalOpen && (
          <GenerateTitlesModal
            isOpen={isGenerateTitlesModalOpen}
            onClose={() => setIsGenerateTitlesModalOpen(false)}
            chapters={book?.chapters || []}
            onSaveTitles={handleSaveGeneratedTitles}
            activeModelConfig={activeModel}
          />
        )}
      </AnimatePresence>

      {/* Batch Import Novel Body Modal */}
      <AnimatePresence>
        {isImportBodyModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[110] p-2 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-5 sm:p-6 w-full max-w-3xl shadow-2xl border border-gray-105 flex flex-col h-[90vh] sm:h-[86vh] max-h-[92vh] min-h-0 relative my-auto"
            >
              {/* Header (Sticky at top) */}
              <div className="flex justify-between items-center border-b pb-3 text-left shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-indigo-50 flex items-center justify-center shrink-0 border border-indigo-100">
                    <Upload className="w-4.5 h-4.5 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-850 text-sm">导入小说正文 (文件上传 / 文本解析)</h3>
                    <p className="text-[10.5px] text-gray-400 font-medium">
                      上传包含多个章节正文的文本文件，系统将智能提取章节标题与正文并导入对应章节
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsImportBodyModalOpen(false)}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              {/* Source Tabs: Upload vs Paste (Sticky under header) */}
              <div className="flex items-center justify-between gap-2 border-b pb-2 shrink-0">
                <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setImportBodySourceTab('upload');
                      triggerBodyFilePicker();
                    }}
                    className={cn(
                      "px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5",
                      importBodySourceTab === 'upload' ? "bg-white text-indigo-600 shadow-2xs" : "text-gray-500 hover:text-gray-800"
                    )}
                    title="点击切换并选择本地正文文件"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    上传文件导入
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportBodySourceTab('paste')}
                    className={cn(
                      "px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5",
                      importBodySourceTab === 'paste' ? "bg-white text-indigo-600 shadow-2xs" : "text-gray-500 hover:text-gray-800"
                    )}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    直接粘贴文本
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {importBodyText && (
                    <button
                      type="button"
                      onClick={() => {
                        setImportBodyText('');
                        setImportBodyFileName('');
                        setImportBodyFileSize(0);
                        setParsedBodyChapters([]);
                      }}
                      className="text-[11px] text-gray-400 hover:text-rose-600 transition-colors cursor-pointer bg-transparent border-0"
                    >
                      清空重新选择
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable Middle Viewport */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1 sm:pr-2 space-y-4 text-left">
                {/* Format instruction banner inside scrollable body */}
                <div className="bg-indigo-50/60 border border-indigo-100/90 rounded-2xl p-3.5 text-left space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                      <Info className="w-3.5 h-3.5 text-indigo-600" />
                      <span>正文文件格式规范说明</span>
                    </div>
                    <button
                      onClick={handleLoadBodyDemoText}
                      className="text-[11px] font-bold text-indigo-700 hover:text-indigo-800 bg-white hover:bg-indigo-50 border border-indigo-200/80 px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 active:scale-95 shadow-2xs"
                    >
                      <Sparkles className="w-3 h-3 text-indigo-600" />
                      载入范例正文 (含仅章节号与带标题章节)
                    </button>
                  </div>
                  <div className="text-[11.5px] text-indigo-800/90 leading-relaxed font-sans space-y-1.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      <div className="bg-white/85 p-2.5 rounded-xl border border-indigo-100/70 font-mono text-gray-750 space-y-0.5">
                        <div className="text-[10.5px] font-bold text-indigo-700">格式一：带标题（支持有/无空格紧凑格式）</div>
                        <div className="text-gray-900 font-bold">第x章 标题 / 第x章标题名</div>
                        <div className="text-gray-500">（如：第1章空降异世界、第一章降临）</div>
                        <div className="text-[10px] text-emerald-600 font-sans pt-0.5 font-medium">✓ 智能识别无空格紧凑标题，规范转写为（第1章 标题名）</div>
                      </div>
                      <div className="bg-white/85 p-2.5 rounded-xl border border-indigo-100/70 font-mono text-gray-750 space-y-0.5">
                        <div className="text-[10.5px] font-bold text-indigo-700">格式二：仅章节号（整行仅有章节标记）</div>
                        <div className="text-gray-900 font-bold">第x章 <span className="text-[10px] text-indigo-600 font-normal">（如：第2章、第十一章）</span></div>
                        <div className="text-gray-500">第x章内容……</div>
                        <div className="text-[10px] text-sky-600 font-sans pt-0.5 font-medium">✓ 严格保存为无标题（第11章），首段完整保留在正文中</div>
                      </div>
                    </div>
                    <p className="text-[11px] text-indigo-700/80">
                      💡 其中 <code className="font-mono font-bold bg-indigo-100/70 px-1 py-0.5 rounded text-indigo-900">x</code> 可以是阿拉伯数字也能是汉字（如 <span className="font-bold text-indigo-900">第1章空降异世界</span>、<span className="font-bold text-indigo-900">第一章降临</span> 或 <span className="font-bold text-indigo-900">第11章 标题</span>）。无论第x章与标题名之间是否有空格，导入功能均能完美识别提取各章节正文并自动将章节序号归一化为阿拉伯数字。
                    </p>
                  </div>
                </div>

                {/* Native file input with id and sr-only */}
                <input
                  id="body-file-upload-input"
                  type="file"
                  ref={bodyFileInputRef}
                  onChange={handleBodyFileInputChange}
                  accept=".txt,.md,.text,text/plain"
                  className="sr-only"
                />

                {importBodySourceTab === 'upload' ? (
                  <div className="space-y-3">
                    {/* Drag and drop zone wrapped as label */}
                    <label
                      htmlFor="body-file-upload-input"
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingBodyFile(true);
                      }}
                      onDragLeave={() => setIsDraggingBodyFile(false)}
                      onDrop={handleBodyFileDrop}
                      onClick={triggerBodyFilePicker}
                      className={cn(
                        "w-full border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-3 block select-none",
                        isDraggingBodyFile 
                          ? "border-indigo-500 bg-indigo-50/80 scale-[1.01]" 
                          : "border-gray-250 bg-gray-50/70 hover:bg-gray-100/80 hover:border-indigo-400"
                      )}
                    >
                      <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-2xs">
                        <Upload className="w-6 h-6 animate-pulse" />
                      </div>
                      <div className="space-y-1">
                        <div className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs active:scale-95 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>点击选择本地正文文件</span>
                        </div>
                        <p className="text-[11px] text-gray-500 pt-1 font-medium">
                          或将文件拖拽至此处，支持 <span className="font-mono font-bold text-gray-700">.txt</span>、<span className="font-mono font-bold text-gray-700">.md</span> 纯文本
                        </p>
                      </div>
                    </label>

                    {isReadingBodyFile && (
                      <div className="flex items-center justify-center gap-2 py-2 text-xs text-indigo-600 font-bold">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>正在读取并智能解析正文文件...</span>
                      </div>
                    )}

                    {importBodyFileName && (
                      <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 flex items-center justify-between">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                          <div className="truncate">
                            <span className="text-xs font-bold text-gray-800">{importBodyFileName}</span>
                            {importBodyFileSize > 0 && (
                              <span className="text-[10px] text-gray-400 ml-2 font-mono">
                                ({importBodyFileSize > 1024 * 1024 
                                  ? (importBodyFileSize / (1024 * 1024)).toFixed(2) + ' MB' 
                                  : (importBodyFileSize / 1024).toFixed(1) + ' KB'})
                              </span>
                            )}
                          </div>
                        </div>
                        <label
                          htmlFor="body-file-upload-input"
                          onClick={triggerBodyFilePicker}
                          className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 bg-white border border-gray-200 px-2.5 py-1 rounded-lg cursor-pointer hover:border-indigo-200 shrink-0 ml-2"
                        >
                          更换文件
                        </label>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <textarea
                      className="w-full h-48 p-3.5 bg-gray-50 focus:bg-white border border-gray-150 focus:border-indigo-250 focus:ring-2 focus:ring-indigo-100 rounded-xl text-xs font-sans leading-relaxed outline-none transition-all resize-y text-gray-700"
                      value={importBodyText}
                      onChange={e => handlePasteBodyTextChange(e.target.value)}
                      placeholder={`请直接粘贴正文文本，例如：\n\n第1章 空降异世界\n李林猛地睁开双眼，刺鼻的消毒水味混合着恶臭……\n\n第2章 避难所的微光\n头盔内部亮起淡蓝色的HUD界面，冰冷的机械播报声……\n\n第十一章 迷雾尽头的真相\n数周的艰难求生与探索之后，李林终于穿过重重封锁……`}
                    />
                    <div className="flex justify-between items-center px-1 text-[11px] text-gray-400">
                      <span>已输入 {importBodyText.length} 字</span>
                    </div>
                  </div>
                )}

                {/* Parsed Result & Import Options Section */}
                {parsedBodyChapters.length > 0 && (
                  <div className="space-y-3 pt-2 border-t">
                    {/* Summary Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/60 border border-emerald-100 rounded-xl px-3.5 py-2.5">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="text-xs font-bold text-emerald-900">
                          已成功识别出 <span className="text-emerald-700 font-black">{parsedBodyChapters.length}</span> 个章节
                        </span>
                        <span className="text-gray-300">|</span>
                        <span className="text-xs font-medium text-emerald-800">
                          正文总字数：<span className="font-bold">{parsedBodyChapters.reduce((acc, c) => acc + c.wordCount, 0).toLocaleString()}</span> 字
                        </span>
                      </div>
                    </div>

                    {/* Import Mode Selector */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-gray-700">导入模式选择：</label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <label className={cn(
                          "flex flex-col p-2.5 rounded-xl border text-left cursor-pointer transition-all",
                          importBodyMode === 'merge' ? "bg-indigo-50/60 border-indigo-300 shadow-2xs" : "bg-gray-50 border-gray-150 hover:bg-gray-100/60"
                        )}>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="radio"
                              name="importBodyMode"
                              checked={importBodyMode === 'merge'}
                              onChange={() => setImportBodyMode('merge')}
                              className="text-indigo-600 focus:ring-indigo-500"
                            />
                            <span className="text-xs font-bold text-gray-850">智能合并更新 (推荐)</span>
                          </div>
                          <p className="text-[10px] text-gray-500 mt-1 pl-4.5 leading-snug">
                            按章节号匹配，更新已有章节正文（保留原有大纲），新章节自动追加
                          </p>
                        </label>

                        <label className={cn(
                          "flex flex-col p-2.5 rounded-xl border text-left cursor-pointer transition-all",
                          importBodyMode === 'append' ? "bg-indigo-50/60 border-indigo-300 shadow-2xs" : "bg-gray-50 border-gray-150 hover:bg-gray-100/60"
                        )}>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="radio"
                              name="importBodyMode"
                              checked={importBodyMode === 'append'}
                              onChange={() => setImportBodyMode('append')}
                              className="text-indigo-600 focus:ring-indigo-500"
                            />
                            <span className="text-xs font-bold text-gray-850">全部追加至末尾</span>
                          </div>
                          <p className="text-[10px] text-gray-500 mt-1 pl-4.5 leading-snug">
                            保留现有章节，从当前全书最后一章之后依次追加所有导入章节
                          </p>
                        </label>

                        <label className={cn(
                          "flex flex-col p-2.5 rounded-xl border text-left cursor-pointer transition-all",
                          importBodyMode === 'replace' ? "bg-rose-50/60 border-rose-300 shadow-2xs" : "bg-gray-50 border-gray-150 hover:bg-gray-100/60"
                        )}>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="radio"
                              name="importBodyMode"
                              checked={importBodyMode === 'replace'}
                              onChange={() => setImportBodyMode('replace')}
                              className="text-rose-600 focus:ring-rose-500"
                            />
                            <span className="text-xs font-bold text-gray-850">全新替换全书</span>
                          </div>
                          <p className="text-[10px] text-gray-500 mt-1 pl-4.5 leading-snug">
                            清空现有章节列表，完全使用导入文件生成的章节初始化全书
                          </p>
                        </label>
                      </div>
                    </div>

                    {/* Chapter List Preview */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-bold text-gray-700">
                        <span>章节解析预览明细 (前 {Math.min(50, parsedBodyChapters.length)} 节)：</span>
                        <span className="text-[10.5px] text-gray-400 font-normal">点击右侧按钮可执行导入</span>
                      </div>
                      <div className="max-h-60 overflow-y-auto overscroll-contain rounded-xl border border-gray-150 divide-y divide-gray-100 bg-white">
                        {parsedBodyChapters.slice(0, 50).map((ch, idx) => {
                          const existingIndex = book?.chapters.findIndex(c => c.order === ch.chapterNum);
                          const isMatchExisting = existingIndex !== undefined && existingIndex >= 0;

                          return (
                            <div key={idx} className="p-2.5 hover:bg-gray-50 text-left transition-colors">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 truncate">
                                  <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-100 text-indigo-700 font-mono text-[11px] font-bold shrink-0">
                                    {ch.chapterNum !== null ? `第${ch.chapterNum}章` : `#${idx + 1}`}
                                  </span>
                                  {ch.hasExplicitTitle && ch.subTitle ? (
                                    <span className="font-bold text-xs text-gray-800 truncate">
                                      {ch.subTitle}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-gray-400 font-normal italic">
                                      （无标题）
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[10.5px] text-gray-400 font-mono">
                                    {ch.wordCount.toLocaleString()} 字
                                  </span>
                                  {importBodyMode === 'merge' && (
                                    isMatchExisting ? (
                                      ch.hasExplicitTitle ? (
                                        <span className="text-[9.5px] bg-amber-50 text-amber-700 border border-amber-200/70 px-1.5 py-0.5 rounded font-medium">
                                          覆盖第 {ch.chapterNum} 章正文及标题
                                        </span>
                                      ) : (
                                        <span className="text-[9.5px] bg-sky-50 text-sky-700 border border-sky-200/70 px-1.5 py-0.5 rounded font-medium">
                                          覆盖第 {ch.chapterNum} 章正文为无标题
                                        </span>
                                      )
                                    ) : (
                                      <span className="text-[9.5px] bg-emerald-50 text-emerald-700 border border-emerald-200/70 px-1.5 py-0.5 rounded font-medium">
                                        新增章节
                                      </span>
                                    )
                                  )}
                                </div>
                              </div>
                              <p className="text-[11px] text-gray-500 line-clamp-1 mt-1 font-serif leading-relaxed">
                                {ch.content.substring(0, 90)}...
                              </p>
                            </div>
                          );
                        })}
                        {parsedBodyChapters.length > 50 && (
                          <div className="p-2 text-center text-xs text-gray-400 bg-gray-50 font-medium">
                            以及其余 {parsedBodyChapters.length - 50} 个章节……
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer (Always Sticky at Bottom) */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t pt-3 mt-auto shrink-0 bg-white z-10">
                <div className="text-[11px] text-gray-400 text-left w-full sm:w-auto">
                  {parsedBodyChapters.length > 0 ? (
                    <span>准备导入 <span className="font-bold text-indigo-600">{parsedBodyChapters.length}</span> 个章节，请核对模式后点击确认</span>
                  ) : (
                    <span>提示：上传正文文件或粘贴正文文本后即可预览导入</span>
                  )}
                </div>

                <div className="flex gap-2 w-full sm:w-auto justify-end shrink-0">
                  <button 
                    onClick={() => setIsImportBodyModalOpen(false)}
                    className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2.5 rounded-xl border hover:bg-gray-100 transition-colors cursor-pointer border-gray-150"
                  >
                    取消
                  </button>
                  <button 
                    onClick={handleExecuteImportBody}
                    disabled={parsedBodyChapters.length === 0}
                    className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed px-5 py-2.5 rounded-xl border-0 transition-all cursor-pointer shadow-md flex items-center justify-center gap-1.5 active:scale-95 text-center"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    确认导入正文 ({parsedBodyChapters.length} 章)
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Current Chapter Outline Modal (Full-Screen Mode) */}
      <AnimatePresence>
        {isEditChapterOutlineModalOpen && book && (
          <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-md flex flex-col z-[110] overflow-hidden">
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.15 }}
              className="bg-slate-50 flex flex-col w-full h-full overflow-hidden text-left"
            >
              {/* Full Screen Header */}
              <div className="h-16 px-4 md:px-8 bg-white border-b border-gray-200 flex items-center justify-between shadow-xs shrink-0 z-10">
                <div className="flex items-center gap-3 md:gap-4 min-w-0">
                  <button
                    onClick={() => {
                      if (book && book.chapters[currentChapterIndex]) {
                        const updatedChapters = [...book.chapters];
                        if (editingChapterOutlineVersion === 'plain') {
                          updatedChapters[currentChapterIndex].plainOutline = editingChapterOutlineContent;
                          updatedChapters[currentChapterIndex].outline = editingChapterOutlineContent || updatedChapters[currentChapterIndex].outline;
                        } else {
                          updatedChapters[currentChapterIndex].structuredOutline = editingChapterOutlineContent;
                          if (editingChapterOutlineContent.trim().length > 0) {
                            updatedChapters[currentChapterIndex].isStructuredOutline = true;
                          }
                          if (!updatedChapters[currentChapterIndex].plainOutline) {
                            updatedChapters[currentChapterIndex].outline = editingChapterOutlineContent;
                          }
                        }
                        updatedChapters[currentChapterIndex].previousSummary = editingPreviousSummaryContent;
                        updateBook({ chapters: updatedChapters });
                      }
                      setIsEditChapterOutlineModalOpen(false);
                    }}
                    className="p-2 hover:bg-gray-100 text-gray-600 rounded-xl transition-colors cursor-pointer flex items-center gap-1 text-xs font-bold shrink-0"
                    title="退出全屏编辑"
                  >
                    <ArrowLeft className="w-4 h-4 text-gray-500" />
                    <span className="hidden sm:inline">退出全屏</span>
                  </button>

                  <div className="h-5 w-px bg-gray-200 shrink-0" />

                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
                      <Edit3 className="w-4 h-4 text-indigo-600" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-gray-800 text-sm md:text-base leading-tight truncate">
                          第 {currentChapterIndex + 1} 章章纲编辑
                        </h3>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100 shrink-0">
                          全屏模式
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 font-medium truncate max-w-md">
                        {book.chapters[currentChapterIndex]?.title || '当前章节'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 md:gap-3 shrink-0">
                  {/* Chapter Quick Jump Select */}
                  <select
                    value={currentChapterIndex}
                    onChange={(e) => {
                      const newIdx = parseInt(e.target.value, 10);
                      if (isNaN(newIdx) || newIdx === currentChapterIndex || !book.chapters[newIdx]) return;
                      const updated = [...book.chapters];
                      if (updated[currentChapterIndex]) {
                        if (editingChapterOutlineVersion === 'plain') {
                          updated[currentChapterIndex].plainOutline = editingChapterOutlineContent;
                          updated[currentChapterIndex].outline = editingChapterOutlineContent || updated[currentChapterIndex].outline;
                        } else {
                          updated[currentChapterIndex].structuredOutline = editingChapterOutlineContent;
                          if (editingChapterOutlineContent.trim().length > 0) {
                            updated[currentChapterIndex].isStructuredOutline = true;
                          }
                          if (!updated[currentChapterIndex].plainOutline) {
                            updated[currentChapterIndex].outline = editingChapterOutlineContent;
                          }
                        }
                        updated[currentChapterIndex].previousSummary = editingPreviousSummaryContent;
                      }
                      updateBook({ chapters: updated });
                      setCurrentChapterIndex(newIdx);
                      const targetCh = updated[newIdx];
                      setEditingChapterOutlineContent(
                        editingChapterOutlineVersion === 'plain'
                          ? getChapterPlainOutline(targetCh)
                          : getChapterStructuredOutline(targetCh)
                      );
                      setEditingPreviousSummaryContent(targetCh.previousSummary || '');
                    }}
                    className="text-xs bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded-xl px-3 py-1.5 font-bold text-gray-700 outline-none cursor-pointer hidden md:block"
                  >
                    {book.chapters.map((ch, idx) => (
                      <option key={ch.id || idx} value={idx}>
                        第 {idx + 1} 章: {ch.title}
                      </option>
                    ))}
                  </select>

                  <button
                    onClick={() => {
                      if (book && book.chapters[currentChapterIndex]) {
                        const updatedChapters = [...book.chapters];
                        if (editingChapterOutlineVersion === 'plain') {
                          updatedChapters[currentChapterIndex].plainOutline = editingChapterOutlineContent;
                          updatedChapters[currentChapterIndex].outline = editingChapterOutlineContent || updatedChapters[currentChapterIndex].outline;
                        } else {
                          updatedChapters[currentChapterIndex].structuredOutline = editingChapterOutlineContent;
                          if (editingChapterOutlineContent.trim().length > 0) {
                            updatedChapters[currentChapterIndex].isStructuredOutline = true;
                          }
                          if (!updatedChapters[currentChapterIndex].plainOutline) {
                            updatedChapters[currentChapterIndex].outline = editingChapterOutlineContent;
                          }
                        }
                        updatedChapters[currentChapterIndex].previousSummary = editingPreviousSummaryContent;
                        updateBook({ chapters: updatedChapters });
                      }
                      setIsEditChapterOutlineModalOpen(false);
                      setActiveTab('body');
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs rounded-xl border border-indigo-200 transition-all cursor-pointer active:scale-95 shadow-2xs"
                    title="前往本章对应的正文编辑界面"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>前往写正文</span>
                  </button>

                  <button
                    onClick={() => {
                      if (book && book.chapters[currentChapterIndex]) {
                        const updatedChapters = [...book.chapters];
                        if (editingChapterOutlineVersion === 'plain') {
                          updatedChapters[currentChapterIndex].plainOutline = editingChapterOutlineContent;
                          updatedChapters[currentChapterIndex].outline = editingChapterOutlineContent || updatedChapters[currentChapterIndex].outline;
                        } else {
                          updatedChapters[currentChapterIndex].structuredOutline = editingChapterOutlineContent;
                          if (editingChapterOutlineContent.trim().length > 0) {
                            updatedChapters[currentChapterIndex].isStructuredOutline = true;
                          }
                          if (!updatedChapters[currentChapterIndex].plainOutline) {
                            updatedChapters[currentChapterIndex].outline = editingChapterOutlineContent;
                          }
                        }
                        updatedChapters[currentChapterIndex].previousSummary = editingPreviousSummaryContent;
                        updateBook({ chapters: updatedChapters });
                      }
                      setIsEditChapterOutlineModalOpen(false);
                    }}
                    className="p-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl transition-colors cursor-pointer border border-red-200/60 font-black flex items-center justify-center shrink-0"
                    title="关闭全屏编辑"
                  >
                    <X className="w-4 h-4 stroke-[2.5]" />
                  </button>
                </div>
              </div>

              {/* Full Screen Scrollable Body */}
              <div className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
                <div className="max-w-5xl mx-auto space-y-5 pb-12">
                  
                  {/* Version Toggle and Reference Template Card */}
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-gray-200 shadow-xs">
                    <div className="flex items-center gap-2">
                      {/* 章纲合并复制按钮：位于大白话/结构化版本按钮左侧 */}
                      <button
                        type="button"
                        id="btn-edit-modal-copy-chapter-outline"
                        onClick={() => {
                          if (book && book.chapters[currentChapterIndex]) {
                            const ch = { ...book.chapters[currentChapterIndex] };
                            if (editingChapterOutlineVersion === 'plain') {
                              ch.plainOutline = editingChapterOutlineContent;
                            } else {
                              ch.structuredOutline = editingChapterOutlineContent;
                            }
                            handleCopyChapterOutline(ch);
                          }
                        }}
                        className="px-2.5 py-1.5 text-xs font-bold text-gray-600 hover:text-indigo-600 bg-gray-50 hover:bg-indigo-50 border border-gray-200 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs shrink-0"
                        title={copiedOutlineCardId === book.chapters[currentChapterIndex]?.id ? "已复制到剪贴板！" : "合并复制章节标题与章纲内容"}
                      >
                        {copiedOutlineCardId === book.chapters[currentChapterIndex]?.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>复制章纲</span>
                      </button>

                      <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => {
                            if (editingChapterOutlineVersion !== 'plain' && book) {
                              const ch = book.chapters[currentChapterIndex];
                              if (ch) ch.structuredOutline = editingChapterOutlineContent;
                              setEditingChapterOutlineVersion('plain');
                              setEditingChapterOutlineContent(getChapterPlainOutline(ch));
                            }
                          }}
                          className={cn(
                            "px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer",
                            editingChapterOutlineVersion === 'plain'
                              ? "bg-white text-amber-900 shadow-2xs font-black"
                              : "text-gray-500 hover:text-gray-800"
                          )}
                        >
                          大白话版本
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingChapterOutlineVersion !== 'structured' && book) {
                              const ch = book.chapters[currentChapterIndex];
                              if (ch) {
                                ch.plainOutline = editingChapterOutlineContent;
                                ch.outline = editingChapterOutlineContent || ch.outline;
                              }
                              setEditingChapterOutlineVersion('structured');
                              setEditingChapterOutlineContent(getChapterStructuredOutline(ch));
                            }
                          }}
                          className={cn(
                            "px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer",
                            editingChapterOutlineVersion === 'structured'
                              ? "bg-white text-emerald-900 shadow-2xs font-black"
                              : "text-gray-500 hover:text-gray-800"
                          )}
                        >
                          结构化版本
                        </button>
                      </div>

                      <span className="text-[11px] text-gray-500 font-medium hidden md:inline">
                        {editingChapterOutlineVersion === 'plain'
                          ? '💡 大白话版本：用于写作生成本章正文时优先抽取（建议约500字通俗情节脉络）'
                          : '💡 结构化版本：用于生成段纲与快速回忆前文（含核心剧情、设定变化、主角属性变化、时间线、空间线）'
                        }
                      </span>
                    </div>

                    <button
                      onClick={() => {
                        if (!editingChapterOutlineContent.trim()) {
                          setEditingChapterOutlineContent(book?.chapterOutlineReferenceFormat || DEFAULT_CHAPTER_OUTLINE_REFERENCE_FORMAT);
                        } else if (confirm("确定要将参考模版追加至当前章纲末尾吗？")) {
                          setEditingChapterOutlineContent(prev => prev + "\n\n" + (book?.chapterOutlineReferenceFormat || DEFAULT_CHAPTER_OUTLINE_REFERENCE_FORMAT));
                        }
                      }}
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-xl border border-indigo-100 transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 shadow-2xs"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      插入结构参考模板
                    </button>
                  </div>

                  {/* Previous Chapter Summary Box (可自由编辑，位于大白话/结构化ui之下，本章章纲文本框之上) */}
                  <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-xs space-y-3">
                    <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-lg bg-amber-50 border border-amber-100 flex items-center justify-center">
                          <BookOpen className="w-3.5 h-3.5 text-amber-700" />
                        </div>
                        <span className="font-bold text-sm text-gray-800">
                          第 {currentChapterIndex + 1} 章前文概括（前情提要）
                        </span>
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80 rounded-md">
                          可自由编辑 • 约300字
                        </span>
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/80 rounded-md hidden sm:inline">
                          越靠近本章描述篇幅越多
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-gray-400">
                          {editingPreviousSummaryContent.length} 字
                        </span>
                        {editingPreviousSummaryContent && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(editingPreviousSummaryContent);
                              alert("已复制前文概要到剪贴板");
                            }}
                            className="p-1 text-gray-400 hover:text-indigo-600 transition-colors cursor-pointer"
                            title="复制前文概要"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {editingPreviousSummaryContent && (
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm("确定要清空本章前文概要内容吗？")) {
                                setEditingPreviousSummaryContent('');
                              }
                            }}
                            className="text-[11px] text-gray-400 hover:text-red-500 transition-colors ml-1 cursor-pointer"
                            title="清空前文概要"
                          >
                            清空
                          </button>
                        )}
                      </div>
                    </div>

                    <textarea
                      rows={4}
                      className="w-full p-4 bg-white border border-gray-200 focus:border-amber-400 focus:ring-4 focus:ring-amber-50 rounded-xl text-xs sm:text-sm font-sans leading-relaxed text-gray-800 outline-none resize-y transition-all placeholder:text-gray-400 shadow-2xs"
                      value={editingPreviousSummaryContent}
                      onChange={(e) => setEditingPreviousSummaryContent(e.target.value)}
                      placeholder={`暂无前文概要。\n您可以直接在此手动输入/修改本章的前文概括，或点击下方【生成前文概要】按钮由AI基于全书截至本章的前文摘要文档自动提炼生成约300字的前情提要（越靠近本章描述篇幅越多）...`}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          if (editingPreviousSummaryContent.trim().length > 0 && !confirm("当前前文概要已有内容，确定要让 AI 重新提炼并覆盖吗？")) {
                            return;
                          }
                          await handleGenerateChapterPreviousSummary(currentChapterIndex);
                        }}
                        disabled={isGeneratingPreviousSummary}
                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
                      >
                        {isGeneratingPreviousSummary ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>正在提炼前文摘要与概括...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>{editingPreviousSummaryContent.trim().length > 0 ? '重新生成前文概要' : '生成前文概要'}</span>
                          </>
                        )}
                      </button>

                      <div className="text-[11px] text-gray-400 flex items-center gap-1">
                        <span>💡 提示：本内容支持随时自由修改；在生成本章章纲时，AI将以此处填写的前文概要作为直接前情依据。</span>
                      </div>
                    </div>
                  </div>

                  {/* Main Chapter Outline Textarea Card */}
                  <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-xs space-y-3">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center">
                          <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
                        </div>
                        <span className="font-bold text-sm text-gray-800">
                          本章章纲正文（{editingChapterOutlineVersion === 'plain' ? '大白话版本' : '结构化版本'}）
                        </span>
                      </div>
                      <span className="font-mono text-xs font-bold text-gray-500 bg-gray-100 px-2.5 py-1 rounded-lg">
                        {editingChapterOutlineContent.length} 字
                      </span>
                    </div>

                    <textarea
                      rows={14}
                      className="w-full p-4 md:p-5 bg-white border border-gray-200 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50 rounded-2xl text-sm font-sans leading-relaxed outline-none transition-all resize-y text-gray-800 shadow-2xs placeholder:text-gray-400"
                      value={editingChapterOutlineContent}
                      onChange={e => setEditingChapterOutlineContent(e.target.value)}
                      placeholder={
                        editingChapterOutlineVersion === 'plain'
                          ? `请输入第 ${currentChapterIndex + 1} 章大白话版本章纲（约500字通俗情节脉络：开局处境 ➔ 动机诉求 ➔ 具体行动/交锋 ➔ 结果与悬念）...`
                          : `请输入第 ${currentChapterIndex + 1} 章结构化版本章纲（包含核心剧情、设定变化、主角属性变化、时间线、空间线）...`
                      }
                    />

                    {/* AI Generate Chapter Outline Button & Reference Badges */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!book || !book.chapters[currentChapterIndex]) return;
                          const targetCh = book.chapters[currentChapterIndex];
                          const hasExisting = editingChapterOutlineContent.trim().length > 0;
                          if (hasExisting && !confirm(`当前已存在${editingChapterOutlineVersion === 'plain' ? '大白话' : '结构化'}章纲内容，确定要让 AI 重新生成并覆盖本章章纲吗？`)) {
                            return;
                          }
                          await handleGenerateChapterOutline(targetCh.id, {
                            version: editingChapterOutlineVersion,
                            previousSummary: editingPreviousSummaryContent,
                            onSuccess: (newOutline) => {
                              setEditingChapterOutlineContent(newOutline);
                            }
                          });
                        }}
                        disabled={generatingOutlineId === book.chapters[currentChapterIndex]?.id}
                        className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-bold text-xs sm:text-sm rounded-xl shadow-xs flex items-center gap-2 transition-all cursor-pointer active:scale-95"
                      >
                        {generatingOutlineId === book.chapters[currentChapterIndex]?.id ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>正在生成本章{editingChapterOutlineVersion === 'plain' ? '大白话' : '结构化'}章纲...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-4 h-4" />
                            <span>
                              {editingChapterOutlineContent.trim().length > 0
                                ? `重新生成本章${editingChapterOutlineVersion === 'plain' ? '大白话' : '结构化'}章纲`
                                : `生成本章${editingChapterOutlineVersion === 'plain' ? '大白话' : '结构化'}章纲`}
                            </span>
                          </>
                        )}
                      </button>

                      <div className="text-[11px] text-gray-500 flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-gray-600">📚 生成参考依据：</span>
                        <span className={cn(
                          "px-2 py-0.5 rounded-md font-bold text-[10px]",
                          editingPreviousSummaryContent.trim()
                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                            : "bg-gray-100 text-gray-400"
                        )}>
                          前文概要（{editingPreviousSummaryContent.trim() ? '已包含' : '未填写/不参考'}）
                        </span>
                        <span className="px-2 py-0.5 rounded-md font-bold text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200">
                          前文摘要（宪章/卷纲/段纲/达标正文）
                        </span>
                        <span className="px-2 py-0.5 rounded-md font-bold text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200">
                          全书设定 & 后续规划
                        </span>
                      </div>
                    </div>
                  </div>

                </div>
              </div>

              {/* Sticky Bottom Actions Bar */}
              <div className="h-16 px-4 md:px-8 bg-white border-t border-gray-200 flex items-center justify-between shadow-sm shrink-0 z-10">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentChapterIndex <= 0}
                    onClick={() => {
                      if (!book || currentChapterIndex <= 0) return;
                      const updatedChapters = [...book.chapters];
                      if (updatedChapters[currentChapterIndex]) {
                        if (editingChapterOutlineVersion === 'plain') {
                          updatedChapters[currentChapterIndex].plainOutline = editingChapterOutlineContent;
                          updatedChapters[currentChapterIndex].outline = editingChapterOutlineContent || updatedChapters[currentChapterIndex].outline;
                        } else {
                          updatedChapters[currentChapterIndex].structuredOutline = editingChapterOutlineContent;
                          if (editingChapterOutlineContent.trim().length > 0) {
                            updatedChapters[currentChapterIndex].isStructuredOutline = true;
                          }
                          if (!updatedChapters[currentChapterIndex].plainOutline) {
                            updatedChapters[currentChapterIndex].outline = editingChapterOutlineContent;
                          }
                        }
                        updatedChapters[currentChapterIndex].previousSummary = editingPreviousSummaryContent;
                      }
                      updateBook({ chapters: updatedChapters });
                      const prevIdx = currentChapterIndex - 1;
                      setCurrentChapterIndex(prevIdx);
                      const prevCh = updatedChapters[prevIdx];
                      setEditingChapterOutlineContent(
                        editingChapterOutlineVersion === 'plain'
                          ? getChapterPlainOutline(prevCh)
                          : getChapterStructuredOutline(prevCh)
                      );
                      setEditingPreviousSummaryContent(prevCh.previousSummary || '');
                    }}
                    className="flex items-center gap-1 px-3.5 py-2 bg-gray-50 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed text-gray-700 font-bold text-xs rounded-xl border border-gray-200 transition-all cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>上一章</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!book) return;
                      const updatedChapters = [...book.chapters];
                      if (updatedChapters[currentChapterIndex]) {
                        if (editingChapterOutlineVersion === 'plain') {
                          updatedChapters[currentChapterIndex].plainOutline = editingChapterOutlineContent;
                          updatedChapters[currentChapterIndex].outline = editingChapterOutlineContent || updatedChapters[currentChapterIndex].outline;
                        } else {
                          updatedChapters[currentChapterIndex].structuredOutline = editingChapterOutlineContent;
                          if (editingChapterOutlineContent.trim().length > 0) {
                            updatedChapters[currentChapterIndex].isStructuredOutline = true;
                          }
                          if (!updatedChapters[currentChapterIndex].plainOutline) {
                            updatedChapters[currentChapterIndex].outline = editingChapterOutlineContent;
                          }
                        }
                        updatedChapters[currentChapterIndex].previousSummary = editingPreviousSummaryContent;
                      }

                      const nextIdx = currentChapterIndex + 1;
                      if (nextIdx < updatedChapters.length) {
                        updateBook({ chapters: updatedChapters });
                        setCurrentChapterIndex(nextIdx);
                        const nextCh = updatedChapters[nextIdx];
                        setEditingChapterOutlineContent(
                          editingChapterOutlineVersion === 'plain'
                            ? getChapterPlainOutline(nextCh)
                            : getChapterStructuredOutline(nextCh)
                        );
                        setEditingPreviousSummaryContent(nextCh.previousSummary || '');
                      } else {
                        const nextOrder = updatedChapters.length + 1;
                        const isChineseStyle = updatedChapters.some(ch => ch.title.match(/^第\s*[一二三四五六七八九十百千]+\s*章/));
                        const defaultTitle = isChineseStyle
                          ? `第${arabicToChinese(nextOrder)}章：未命名`
                          : `第${nextOrder}章：未命名`;
                        const newChapter: Chapter = {
                          id: Date.now().toString(),
                          title: defaultTitle,
                          outline: '',
                          content: '',
                          order: nextOrder
                        };
                        const nextList = [...updatedChapters, newChapter];
                        updateBook({ chapters: nextList });
                        setCurrentChapterIndex(nextIdx);
                        setEditingChapterOutlineContent('');
                        setEditingPreviousSummaryContent('');
                      }
                    }}
                    className="flex items-center gap-1 px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs rounded-xl border border-indigo-200 transition-all cursor-pointer active:scale-95"
                  >
                    <span>下一章</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>

                  <span className="text-xs font-mono text-gray-400 ml-2 hidden sm:inline">
                    第 {currentChapterIndex + 1} / {book.chapters.length} 章
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <button 
                    onClick={() => setIsEditChapterOutlineModalOpen(false)}
                    className="text-xs font-bold text-gray-500 bg-gray-50 hover:bg-gray-100 px-4 py-2 rounded-xl border border-gray-200 transition-colors cursor-pointer"
                  >
                    取消
                  </button>
                  <button 
                    onClick={() => {
                      if (!book) return;
                      const updatedChapters = [...book.chapters];
                      if (updatedChapters[currentChapterIndex]) {
                        if (editingChapterOutlineVersion === 'plain') {
                          updatedChapters[currentChapterIndex].plainOutline = editingChapterOutlineContent;
                          updatedChapters[currentChapterIndex].outline = editingChapterOutlineContent || updatedChapters[currentChapterIndex].outline;
                        } else {
                          updatedChapters[currentChapterIndex].structuredOutline = editingChapterOutlineContent;
                          if (editingChapterOutlineContent.trim().length > 0) {
                            updatedChapters[currentChapterIndex].isStructuredOutline = true;
                          }
                          if (!updatedChapters[currentChapterIndex].plainOutline) {
                            updatedChapters[currentChapterIndex].outline = editingChapterOutlineContent;
                          }
                        }
                        updatedChapters[currentChapterIndex].previousSummary = editingPreviousSummaryContent;
                        updateBook({ chapters: updatedChapters });
                      }
                      setIsEditChapterOutlineModalOpen(false);
                    }}
                    className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-5 py-2 rounded-xl border-0 transition-all cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    保存章纲修改
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Import Standard Format Example Document Modal */}
      <AnimatePresence>
        {isImportDocExampleModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[85vh]"
            >
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">系统导入标准格式示范文档</h3>
                    <p className="text-[10px] text-gray-400 font-medium">全兼容无校验提取引擎 — 支持多种标准与非校验格式</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsImportDocExampleModalOpen(false)}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              {/* Tab switcher */}
              <div className="flex gap-2 bg-gray-100 p-1 rounded-xl">
                <button
                  onClick={() => setActiveExampleDocTab('outline')}
                  className={cn(
                    "flex-1 py-1.5 rounded-lg text-xs font-bold transition-all text-center cursor-pointer",
                    activeExampleDocTab === 'outline'
                      ? "bg-white text-indigo-600 shadow-sm"
                      : "text-gray-500 hover:text-gray-800"
                  )}
                >
                  1. 批量章纲导入示范格式 (TXT)
                </button>
                <button
                  onClick={() => setActiveExampleDocTab('json')}
                  className={cn(
                    "flex-1 py-1.5 rounded-lg text-xs font-bold transition-all text-center cursor-pointer",
                    activeExampleDocTab === 'json'
                      ? "bg-white text-indigo-600 shadow-sm"
                      : "text-gray-500 hover:text-gray-800"
                  )}
                >
                  2. 全量项目数据示范格式 (JSON)
                </button>
              </div>

              <div className="flex-1 overflow-y-auto pr-1 space-y-3 py-1 text-left">
                {activeExampleDocTab === 'outline' ? (
                  <div className="space-y-2">
                    <div className="bg-indigo-50/60 p-3 rounded-2xl border border-indigo-100 text-xs text-indigo-900 leading-relaxed">
                      <p className="font-bold flex items-center gap-1 text-indigo-700">
                        <span>💡 文本全兼容解析规则：</span>
                      </p>
                      <ul className="list-disc list-inside mt-1 space-y-0.5 text-[11px] text-indigo-800/80">
                        <li>支持“第一章 标题”、“第1章 标题”、“Chapter 1”、“1. 标题”等常见章节前缀。</li>
                        <li>若文本中无任何章节标记，系统将自动按双空行段落切分，无校验数据也能100%成功导入！</li>
                      </ul>
                    </div>

                    <div className="relative">
                      <textarea
                        readOnly
                        className="w-full h-64 p-4 bg-gray-900 text-gray-100 border border-gray-800 rounded-2xl text-xs font-mono leading-relaxed outline-none resize-none select-text"
                        value={STANDARD_IMPORT_OUTLINE_DEMO_TEXT}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="bg-indigo-50/60 p-3 rounded-2xl border border-indigo-100 text-xs text-indigo-900 leading-relaxed">
                      <p className="font-bold flex items-center gap-1 text-indigo-700">
                        <span>💡 全量项目数据规范 (JSON)：</span>
                      </p>
                      <ul className="list-disc list-inside mt-1 space-y-0.5 text-[11px] text-indigo-800/80">
                        <li>包含 title, description, constitution, fullOutline, characters, chapters 等完整字段。</li>
                        <li>即使缺少部分字段，系统也会填充默认占位符，不产生阻塞性错误。</li>
                      </ul>
                    </div>

                    <div className="relative">
                      <textarea
                        readOnly
                        className="w-full h-64 p-4 bg-gray-900 text-emerald-400 border border-gray-800 rounded-2xl text-xs font-mono leading-relaxed outline-none resize-none select-text"
                        value={STANDARD_FULL_BOOK_JSON_DEMO_TEXT}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-2 border-t pt-3 mt-1 justify-between items-center">
                <button 
                  onClick={() => {
                    const textToCopy = activeExampleDocTab === 'outline' ? STANDARD_IMPORT_OUTLINE_DEMO_TEXT : STANDARD_FULL_BOOK_JSON_DEMO_TEXT;
                    navigator.clipboard.writeText(textToCopy);
                    alert("示范文档已成功复制到剪贴板！");
                  }}
                  className="text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-4 py-2 rounded-xl border border-indigo-200/80 transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
                >
                  <Copy className="w-3.5 h-3.5" />
                  一键复制示范文本
                </button>

                <div className="flex gap-2">
                  <button 
                    onClick={() => setIsImportDocExampleModalOpen(false)}
                    className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2 rounded-xl border hover:bg-gray-100 transition-colors cursor-pointer border-gray-150"
                  >
                    关闭
                  </button>
                  {activeExampleDocTab === 'outline' && (
                    <button 
                      onClick={() => {
                        setImportChapterOutlineText(STANDARD_IMPORT_OUTLINE_DEMO_TEXT);
                        setIsImportDocExampleModalOpen(false);
                      }}
                      className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-4 py-2 rounded-xl transition-all cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      填入并使用此范文
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Convert Body Content to Chapter Outline Modal */}
      <AnimatePresence>
        {isConvertToOutlineModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[88vh]"
            >
              {/* Header */}
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">正文转章纲</h3>
                    {/* 两种转换模式选择器：独立转换 与 完整转换（删除原本说明文本，在此位置增加独立和完整两个按钮，用户只能选择一个） */}
                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                      <button
                        type="button"
                        id="btn-convert-mode-independent"
                        onClick={() => handleSetConvertMode('independent')}
                        className={cn(
                          "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border",
                          convertOutlineMode === 'independent'
                            ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                            : "bg-gray-100 text-gray-600 hover:text-gray-900 border-gray-250 hover:bg-gray-200"
                        )}
                        title="独立转换：模型只看本章正文转换章纲"
                      >
                        独立
                      </button>
                      <button
                        type="button"
                        id="btn-convert-mode-complete"
                        onClick={() => handleSetConvertMode('complete')}
                        className={cn(
                          "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border",
                          convertOutlineMode === 'complete'
                            ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                            : "bg-gray-100 text-gray-600 hover:text-gray-900 border-gray-250 hover:bg-gray-200"
                        )}
                        title="完整转换：模型先看正文转章纲，再看前文摘要完善本章章纲"
                      >
                        完整
                      </button>

                      {/* 防锁屏防熄屏设置按钮 */}
                      <button
                        type="button"
                        id="btn-toggle-keep-screen-awake"
                        onClick={handleToggleKeepScreenAwake}
                        className={cn(
                          "px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border flex items-center gap-1.5 shadow-2xs active:scale-95 ml-1",
                          keepScreenAwakeOnConvert
                            ? "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
                            : "bg-gray-100 text-gray-500 border-gray-250 hover:bg-gray-200"
                        )}
                        title="防熄屏防锁屏设置：参考手机播放视频防熄屏原理，开启后在转换过程中保持屏幕常亮，避免手机自动锁屏导致转换中断"
                      >
                        <Sun className={cn("w-3.5 h-3.5", keepScreenAwakeOnConvert ? "text-amber-500 fill-amber-400" : "text-gray-400")} />
                        <span>防熄屏: {keepScreenAwakeOnConvert ? '开启' : '关闭'}</span>
                      </button>
                    </div>
                  </div>
                </div>
                <button 
                  type="button"
                  onClick={handlePauseAndExitConversion}
                  title={isConvertingContentToOutline ? "暂停并退出" : "关闭"}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent text-gray-400 hover:text-gray-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 防锁屏防熄屏设置提示条（参考手机播放视频防熄屏原理） */}
              <div className="flex items-center justify-between bg-amber-50/70 border border-amber-200/90 rounded-2xl px-3.5 py-2 text-left shadow-2xs">
                <div className="flex items-center gap-2.5 min-w-0 pr-2">
                  <div className={cn(
                    "w-7 h-7 rounded-xl flex items-center justify-center shrink-0 transition-colors",
                    keepScreenAwakeOnConvert ? "bg-amber-100 text-amber-600" : "bg-gray-100 text-gray-400"
                  )}>
                    <Sun className={cn("w-4 h-4", keepScreenAwakeOnConvert ? "text-amber-600 fill-amber-500" : "text-gray-400")} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-gray-800">
                        防熄屏 · 防锁屏常亮设置
                      </span>
                      {keepScreenAwakeOnConvert && (
                        <span className="text-[10px] text-emerald-700 bg-emerald-100/90 border border-emerald-300 px-1.5 py-0.2 rounded font-bold shrink-0">
                          视频常亮保活已就绪
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500 truncate mt-0.5">
                      参考手机播放视频防熄屏原理，转换时保持屏幕常亮，避免手机自动锁屏导致转换中断
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  id="btn-toggle-keep-screen-awake-banner"
                  onClick={handleToggleKeepScreenAwake}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border shrink-0 shadow-2xs active:scale-95 flex items-center gap-1.5",
                    keepScreenAwakeOnConvert
                      ? "bg-amber-500 hover:bg-amber-600 text-white border-amber-600 shadow-amber-200"
                      : "bg-white hover:bg-gray-50 text-gray-600 border-gray-300"
                  )}
                >
                  <Sun className={cn("w-3.5 h-3.5", keepScreenAwakeOnConvert ? "text-white fill-white" : "text-gray-400")} />
                  <span>{keepScreenAwakeOnConvert ? '已开启' : '已关闭'}</span>
                </button>
              </div>

              {/* Result / Status Notice */}
              {conversionResultMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 font-medium text-left whitespace-pre-line leading-relaxed">
                  {conversionResultMessage}
                </div>
              )}

              {/* Progress bar when converting */}
              {isConvertingContentToOutline && convertingProgress && (
                <div className="p-3.5 bg-amber-50/90 border border-amber-200 rounded-2xl text-left space-y-2.5 shadow-sm">
                  <div className="flex justify-between items-center text-xs font-bold text-amber-900">
                    <span className="flex items-center gap-1.5 truncate pr-2">
                      <Sparkles className="w-3.5 h-3.5 animate-spin text-amber-600 shrink-0" />
                      正在提炼：【{convertingProgress.chapterTitle}】
                    </span>
                    <span className="font-mono text-amber-700 font-extrabold shrink-0">
                      {convertingProgress.current} / {convertingProgress.total} ({Math.round((convertingProgress.current / convertingProgress.total) * 100)}%)
                    </span>
                  </div>
                  <div className="w-full bg-amber-100 h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-amber-500 h-full rounded-full transition-all duration-300"
                      style={{ width: `${(convertingProgress.current / convertingProgress.total) * 100}%` }}
                    />
                  </div>

                  {/* Keep awake active status indicator */}
                  <div className="flex items-center justify-between text-[11px] pt-0.5">
                    {keepScreenAwakeOnConvert ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-800 font-bold bg-emerald-100/90 px-2.5 py-0.5 rounded-full border border-emerald-300 shadow-2xs">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        ☀️ 防熄屏已激活（视频常亮保护中，手机不会自动锁屏）
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-gray-500 font-medium bg-gray-100 px-2 py-0.5 rounded-full border border-gray-200">
                        防熄屏已关闭（可能会随手机系统设定的时间休眠）
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleToggleKeepScreenAwake}
                      className="text-[10px] text-amber-800 underline hover:text-amber-950 font-bold cursor-pointer ml-2 shrink-0"
                    >
                      {keepScreenAwakeOnConvert ? '临时关闭' : '立即开启'}
                    </button>
                  </div>
                </div>
              )}

              {/* Chapter Selection Checklist */}
              <div className="flex-1 overflow-y-auto pr-1 space-y-2 text-left max-h-60">
                <div className="flex flex-col gap-2 pb-1">
                  <div className="flex justify-between items-center text-xs text-gray-500 font-bold px-1">
                    <span>选择需要转换的章节列表：</span>
                  </div>

                  {/* 转换按钮与标准按钮网格：大白话标准位于一键正文转大白话右侧，结构化标准位于大白话标准正下方 */}
                  <div className="grid grid-cols-[auto_auto_auto] gap-x-2 gap-y-1.5 items-center px-1">
                    {/* 第一行 */}
                    <button
                      type="button"
                      id="btn-convert-content-to-plain"
                      disabled={isConvertingContentToOutline}
                      onClick={handleConvertContentToPlainOutlines}
                      className="text-[11px] font-extrabold text-teal-800 hover:text-teal-950 bg-teal-50 hover:bg-teal-100 border border-teal-300 px-3 py-1 rounded-lg transition-all cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1 shadow-2xs active:scale-95"
                      title="选中所有包含正文且大白话章纲少于200字的章节，按顺序调用模型依据正文提炼并生成大白话章纲"
                    >
                      <Sparkles className="w-3 h-3 text-teal-600" />
                      一键正文转大白话
                    </button>

                    {/* 大白话标准 按钮（位于一键正文转大白话按钮右侧） */}
                    <button
                      type="button"
                      id="btn-plain-outline-standard"
                      onClick={handleOpenPlainStandardModal}
                      className="text-[11px] font-extrabold text-teal-800 hover:text-teal-950 bg-teal-100/90 hover:bg-teal-200 border border-teal-300 px-3 py-1 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 shadow-2xs active:scale-95"
                      title="点击进入本书大白话章纲标准界面，自定义大白话转换标准与提示词规则"
                    >
                      <SlidersHorizontal className="w-3 h-3 text-teal-700" />
                      大白话标准
                    </button>

                    {/* 一键白转结构化 按钮 */}
                    <button
                      type="button"
                      id="btn-convert-plain-to-structured"
                      disabled={isConvertingContentToOutline}
                      onClick={handleConvertPlainToStructured}
                      className="text-[11px] font-extrabold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-250 px-3 py-1 rounded-lg transition-all cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1 shadow-2xs active:scale-95"
                      title="将所有结构化版本章纲空置、且大白话版本章纲高于50字的章节，移动到结构化版本中，并将大白话版本内容清空归零"
                    >
                      <ArrowRightLeft className="w-3 h-3 text-indigo-600" />
                      一键白转结构化
                    </button>

                    {/* 第二行 */}
                    <button
                      type="button"
                      id="btn-select-non-structured-outlines"
                      disabled={isConvertingContentToOutline}
                      onClick={() => {
                        const nonStructuredWithContent = (book?.chapters || []).filter(
                          c => (c.content && c.content.trim().length > 0) && (!c.isStructuredOutline || !getChapterStructuredOutline(c) || getChapterStructuredOutline(c).trim().length < 200)
                        );
                        setSelectedChapterIdsToConvert(nonStructuredWithContent.map(c => c.id));
                      }}
                      className="text-[11px] font-extrabold text-amber-800 hover:text-amber-950 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-3 py-1 rounded-lg transition-all cursor-pointer disabled:opacity-40 flex items-center justify-center gap-1 shadow-2xs active:scale-95"
                      title="自动勾选所有没有【结构化】标记或结构化章纲不达标（且有正文）的章节进行转化"
                    >
                      <Sparkles className="w-3 h-3 text-amber-600" />
                      一键转化非结构化章纲
                    </button>

                    {/* 结构化标准 按钮（位于大白话标准按钮正下方） */}
                    <button
                      type="button"
                      id="btn-structured-outline-standard"
                      onClick={handleOpenStructuredStandardModal}
                      className="text-[11px] font-extrabold text-indigo-800 hover:text-indigo-950 bg-indigo-100/90 hover:bg-indigo-200 border border-indigo-300 px-3 py-1 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 shadow-2xs active:scale-95"
                      title="点击进入本书结构化章纲标准界面，自定义结构化转换标准与提示词规则"
                    >
                      <SlidersHorizontal className="w-3 h-3 text-indigo-700" />
                      结构化标准
                    </button>

                    {/* 快捷全选按钮群 */}
                    <div className="flex items-center gap-1 justify-end flex-wrap">
                      <button
                        type="button"
                        disabled={isConvertingContentToOutline}
                        onClick={() => {
                          const needed = (book?.chapters || []).filter(
                            c => (c.content && c.content.trim().length > 0) && getChapterPlainOutline(c).trim().length < 200
                          );
                          setSelectedChapterIdsToConvert(needed.map(c => c.id));
                        }}
                        className="text-[10px] text-teal-750 hover:text-teal-950 font-bold cursor-pointer disabled:opacity-40 bg-teal-50 hover:bg-teal-100 px-1.5 py-1 rounded border border-teal-200"
                        title="勾选所有有正文但大白话章纲少于200字的章节"
                      >
                        大白话&lt;200字
                      </button>
                      <button
                        type="button"
                        disabled={isConvertingContentToOutline}
                        onClick={() => {
                          const needed = (book?.chapters || []).filter(
                            c => (c.content && c.content.trim().length > 0) && (!getChapterStructuredOutline(c) || getChapterStructuredOutline(c).trim().length < 200)
                          );
                          setSelectedChapterIdsToConvert(needed.map(c => c.id));
                        }}
                        className="text-[10px] text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer disabled:opacity-40 bg-indigo-50 hover:bg-indigo-100 px-1.5 py-1 rounded border border-indigo-100"
                        title="只勾选有正文但尚未生成结构化章纲或结构化章纲字数不达标(<200字)的章节"
                      >
                        结构化&lt;200字
                      </button>
                      <button
                        type="button"
                        disabled={isConvertingContentToOutline}
                        onClick={() => {
                          const withContent = (book?.chapters || []).filter(c => c.content && c.content.trim().length > 0);
                          setSelectedChapterIdsToConvert(withContent.map(c => c.id));
                        }}
                        className="text-[10px] text-gray-600 hover:text-gray-800 font-bold cursor-pointer disabled:opacity-40 bg-gray-100 hover:bg-gray-200 px-1.5 py-1 rounded border border-gray-200"
                        title="全选所有有正文的章节"
                      >
                        全选正文
                      </button>
                      <button
                        type="button"
                        disabled={isConvertingContentToOutline}
                        onClick={() => setSelectedChapterIdsToConvert([])}
                        className="text-[10px] text-gray-400 hover:text-gray-600 font-bold cursor-pointer disabled:opacity-40 px-1 py-1"
                      >
                        清空
                      </button>
                    </div>
                  </div>
                </div>

                {(!book?.chapters || book.chapters.length === 0) ? (
                  <div className="text-center py-8 text-gray-400 text-xs border border-dashed rounded-2xl">
                    当前书籍暂无任何章节，请先添加章节。
                  </div>
                ) : (
                  book.chapters.map((ch, idx) => {
                    const hasContent = ch.content && ch.content.trim().length > 0;
                    const charCount = ch.content ? ch.content.trim().length : 0;
                    const isChecked = selectedChapterIdsToConvert.includes(ch.id);
                    const status = conversionStatusMap[ch.id];
                    const structOutline = getChapterStructuredOutline(ch);
                    const outlineLen = structOutline ? structOutline.trim().length : 0;
                    const isStructured = !!ch.isStructuredOutline && outlineLen >= 200;
                    const plainOutline = getChapterPlainOutline(ch);
                    const plainLen = plainOutline ? plainOutline.trim().length : 0;

                    return (
                      <div
                        key={ch.id}
                        onClick={() => {
                          if (isConvertingContentToOutline || !hasContent) return;
                          if (isChecked) {
                            setSelectedChapterIdsToConvert(prev => prev.filter(id => id !== ch.id));
                          } else {
                            setSelectedChapterIdsToConvert(prev => [...prev, ch.id]);
                          }
                        }}
                        className={cn(
                          "p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 select-none",
                          !hasContent 
                            ? "bg-gray-50 border-gray-150 opacity-60 cursor-not-allowed" 
                            : isChecked 
                              ? "bg-indigo-50/50 border-indigo-200 cursor-pointer hover:bg-indigo-50" 
                              : "bg-white border-gray-150 cursor-pointer hover:border-gray-250"
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={!hasContent || isConvertingContentToOutline}
                            onChange={() => {}} // Handled by container onClick
                            className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-xs font-bold text-gray-800 truncate">
                                {ch.title || `第${idx + 1}章`}
                              </p>
                              {/* 结构化章纲标记 (仅在此正文转章纲界面展示) */}
                              {isStructured && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-700 bg-emerald-100/90 border border-emerald-300/80 px-1.5 py-0.5 rounded-md shadow-2xs">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600 stroke-[2.5]" />
                                  结构化
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                              {hasContent ? (
                                <span className={cn(
                                  "text-[10px] font-bold px-1.5 py-0.5 rounded border",
                                  charCount > 1000 
                                    ? "text-emerald-750 bg-emerald-50 border-emerald-200" 
                                    : "text-gray-650 bg-gray-50 border-gray-200"
                                )}>
                                  正文字数: {charCount.toLocaleString()} 字
                                </span>
                              ) : (
                                <span className="text-[10px] font-bold text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                                  正文为空
                                </span>
                              )}

                              {plainLen === 0 ? (
                                <span className="text-[10px] font-bold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                                  大白话未生成
                                </span>
                              ) : plainLen < 200 ? (
                                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                  大白话少于200字 ({plainLen}字)
                                </span>
                              ) : (
                                <span className="text-[10px] font-bold text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                                  大白话: {plainLen}字
                                </span>
                              )}

                              {!structOutline || outlineLen === 0 ? (
                                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                  结构化未生成
                                </span>
                              ) : outlineLen < 200 ? (
                                <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                  结构化不达标 ({outlineLen}字)
                                </span>
                              ) : (
                                <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50/80 px-1.5 py-0.5 rounded border border-indigo-100/60">
                                  结构化: {outlineLen}字
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Status tag */}
                        <div>
                          {status === 'processing' && (
                            <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200 flex items-center gap-1 animate-pulse">
                              <Sparkles className="w-3 h-3 animate-spin" />
                              正在提炼...
                            </span>
                          )}
                          {status === 'done' && (
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200 flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              已完成
                            </span>
                          )}
                          {status === 'failed' && (
                            <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-1 rounded-lg border border-rose-200">
                              提炼失败
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 border-t pt-3 mt-1 justify-between items-center">
                <span className="text-xs text-gray-500 font-medium">
                  已选择 <strong className="text-indigo-600">{selectedChapterIdsToConvert.length}</strong> 个章节
                </span>

                <div className="flex gap-2">
                  <button 
                    type="button"
                    onClick={handlePauseAndExitConversion}
                    className="text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 px-4 py-2 rounded-xl border border-gray-250 transition-colors cursor-pointer flex items-center gap-1.5 active:scale-95"
                  >
                    {isConvertingContentToOutline ? (
                      <>
                        <X className="w-3.5 h-3.5 text-rose-500" />
                        <span>暂停退出</span>
                      </>
                    ) : conversionResultMessage ? (
                      '完成并关闭'
                    ) : (
                      '退出'
                    )}
                  </button>
                  <button 
                    type="button"
                    disabled={isConvertingContentToOutline || selectedChapterIdsToConvert.length === 0}
                    onClick={handleStartConvertContentToOutlines}
                    className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-5 py-2 rounded-xl transition-all cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed border-0"
                  >
                    {isConvertingContentToOutline ? (
                      <>
                        <Sparkles className="w-3.5 h-3.5 animate-spin" />
                        正在逐章提炼中...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        开始一键提炼章纲（{convertOutlineMode === 'independent' ? '独立模式' : '完整模式'} · {selectedChapterIdsToConvert.length}）
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 本书大白话章纲标准 设置弹窗 */}
      <AnimatePresence>
        {isPlainStandardModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-[150] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-150 flex flex-col gap-4 relative max-h-[88vh]"
            >
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-teal-50 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4 text-teal-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">
                      《{book?.title || '本书'}》大白话章纲标准
                    </h3>
                    <p className="text-[10px] text-gray-400 font-medium">
                      设定本书将正文提炼为大白话章纲时的模型标准与提示词规则（无固定格式，自由描述即可）
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPlainStandardModalOpen(false)}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              <div className="flex flex-col gap-2 flex-1 min-h-0 text-left">
                <div className="flex justify-between items-center text-xs text-gray-500 font-bold">
                  <span>标准提示词内容：</span>
                  <span className="text-[10px] text-gray-400 font-normal">
                    当前字数: {editingPlainStandard.length} 字
                  </span>
                </div>
                <textarea
                  value={editingPlainStandard}
                  onChange={e => setEditingPlainStandard(e.target.value)}
                  placeholder="在此输入大白话章纲转换标准提示词，例如要求提炼男主起因、心理动机、行动发展与结果，控制在500字左右..."
                  className="w-full flex-1 min-h-[280px] p-3.5 bg-gray-50 border border-gray-200 rounded-2xl text-xs text-gray-800 leading-relaxed font-sans focus:outline-none focus:ring-2 focus:ring-teal-500 resize-none"
                />
                <p className="text-[11px] text-gray-500 bg-teal-50/60 border border-teal-100 p-2.5 rounded-xl leading-relaxed">
                  💡 <strong>提示</strong>：该标准为无固定格式自由提示词。模型执行「一键正文转大白话」时将严格遵照此段标准，指导模型提炼出符合您心意的大白话叙事章纲。
                </p>
              </div>

              <div className="flex justify-between items-center border-t pt-3 mt-1">
                <button
                  type="button"
                  onClick={() => setEditingPlainStandard(DEFAULT_PLAIN_OUTLINE_STANDARD)}
                  className="text-xs font-bold text-gray-500 hover:text-gray-800 bg-gray-100 hover:bg-gray-200 px-3.5 py-2 rounded-xl transition-all cursor-pointer border-0"
                >
                  恢复默认标准
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPlainStandardModalOpen(false)}
                    className="text-xs font-bold text-gray-500 bg-gray-50 hover:bg-gray-100 px-4 py-2 rounded-xl border border-gray-200 transition-colors cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePlainStandard}
                    className="text-xs font-bold text-white bg-teal-600 hover:bg-teal-700 px-5 py-2 rounded-xl transition-all cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95 border-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    保存标准
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 本书结构化章纲标准 设置弹窗 */}
      <AnimatePresence>
        {isStructuredStandardModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-[150] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-150 flex flex-col gap-4 relative max-h-[88vh]"
            >
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">
                      《{book?.title || '本书'}》结构化章纲标准
                    </h3>
                    <p className="text-[10px] text-gray-400 font-medium">
                      设定本书将正文提炼为结构化章纲时的模型标准与提示词规则（无固定格式，自由描述即可）
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsStructuredStandardModalOpen(false)}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              <div className="flex flex-col gap-2 flex-1 min-h-0 text-left">
                <div className="flex justify-between items-center text-xs text-gray-500 font-bold">
                  <span>标准提示词内容：</span>
                  <span className="text-[10px] text-gray-400 font-normal">
                    当前字数: {editingStructuredStandard.length} 字
                  </span>
                </div>
                <textarea
                  value={editingStructuredStandard}
                  onChange={e => setEditingStructuredStandard(e.target.value)}
                  placeholder="在此输入结构化章纲转换标准提示词，例如要求包含【核心剧情】、【设定变化】、【主角属性变化】、【时间线】、【空间线】等模块..."
                  className="w-full flex-1 min-h-[280px] p-3.5 bg-gray-50 border border-gray-200 rounded-2xl text-xs text-gray-800 leading-relaxed font-sans focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
                <p className="text-[11px] text-gray-500 bg-indigo-50/60 border border-indigo-100 p-2.5 rounded-xl leading-relaxed">
                  💡 <strong>提示</strong>：该标准为无固定格式自由提示词。模型执行「开始一键提炼章纲」时将严格遵照此段标准提炼各模块，并写入结构化版本章纲中。
                </p>
              </div>

              <div className="flex justify-between items-center border-t pt-3 mt-1">
                <button
                  type="button"
                  onClick={() => setEditingStructuredStandard(DEFAULT_STRUCTURED_OUTLINE_STANDARD)}
                  className="text-xs font-bold text-gray-500 hover:text-gray-800 bg-gray-100 hover:bg-gray-200 px-3.5 py-2 rounded-xl transition-all cursor-pointer border-0"
                >
                  恢复默认标准
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsStructuredStandardModalOpen(false)}
                    className="text-xs font-bold text-gray-500 bg-gray-50 hover:bg-gray-100 px-4 py-2 rounded-xl border border-gray-200 transition-colors cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveStructuredStandard}
                    className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-5 py-2 rounded-xl transition-all cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95 border-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    保存标准
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* AI Extract Outline Rules Real-time Iteration & Generation Modal */}
      <AnimatePresence>
        {isExtractingOutlineModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[130] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-4xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[90vh]"
            >
              {/* Header */}
              <div className="flex justify-between items-start border-b pb-3 text-left">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0 shadow-2xs mt-0.5">
                    <Sparkles className="w-5 h-5 text-indigo-600 animate-pulse" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="font-bold text-gray-850 text-base">
                        大白话章纲 AI 精准解构与撰写规则提炼
                      </h3>
                      {isExtractingOutlineActive ? (
                        <span className="text-[11px] font-extrabold text-indigo-750 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md flex items-center gap-1 animate-pulse">
                          <Loader2 className="w-3 h-3 animate-spin text-indigo-600" />
                          逐章解构迭代中 (已处理 {extractingOutlineLogs.length}/{extractingOutlineChaptersList.length} 章)
                        </span>
                      ) : isExtractingOutlinePaused ? (
                        <span className="text-[11px] font-extrabold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md flex items-center gap-1">
                          <Pause className="w-3 h-3 text-amber-600" />
                          已暂停 (支持断点续跑)
                        </span>
                      ) : extractingOutlineCurrentIndex >= extractingOutlineChaptersList.length && extractingOutlineChaptersList.length > 0 ? (
                        <span className="text-[11px] font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          全部章节解析完成 • 已自动保存
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-gray-500 font-medium mt-1 leading-relaxed">
                      💡 <strong className="text-indigo-900">标杆解构范式：</strong>严格按照「开局情境 ➔ 情绪与欲望靶向 ➔ 设定交代载体与代入感 ➔ 状态转换 ➔ 结尾动作留钩」逐章精准解构，提炼实战心法，杜绝车轱辘话与空洞套话。
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => {
                    if (isExtractingOutlineActive) {
                      handlePauseExtractOutlineRules();
                    }
                    setIsExtractingOutlineModalOpen(false);
                  }}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent text-gray-400 hover:text-gray-600 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Progress & Control Bar */}
              <div className="bg-slate-50/90 rounded-2xl p-4 border border-slate-200/80 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold text-gray-700">
                      已迭代章节数：
                    </span>
                    <div 
                      className="inline-flex items-center gap-1 bg-white border border-indigo-200 px-2 py-0.5 rounded-lg shadow-2xs"
                      title={isExtractingOutlineActive ? "解析中（暂停后可手动编辑修改已迭代章节数）" : "可手动修改已迭代章节数（支持自定义断点续跑）"}
                    >
                      <span className="text-gray-400 text-xs font-medium">第</span>
                      <input 
                        type="number"
                        min="0"
                        max={extractingOutlineChaptersList.length}
                        disabled={isExtractingOutlineActive}
                        className="w-10 px-0.5 text-center font-mono font-black text-indigo-700 text-xs outline-none bg-transparent disabled:opacity-75"
                        value={Math.min(extractingOutlineCurrentIndex, extractingOutlineChaptersList.length)}
                        onChange={e => {
                          const val = Math.min(extractingOutlineChaptersList.length, Math.max(0, parseInt(e.target.value) || 0));
                          setExtractingOutlineCurrentIndex(val);
                          saveExtractedRuleToBook(extractedOutlineRuleText, extractingOutlineTargetRuleId, val);
                        }}
                      />
                      <span className="text-gray-400 text-xs font-medium">/ {extractingOutlineChaptersList.length} 章</span>
                    </div>
                    <span className="text-xs text-gray-500 font-bold">
                      ({Math.round((Math.min(extractingOutlineCurrentIndex, extractingOutlineChaptersList.length) / Math.max(1, extractingOutlineChaptersList.length)) * 100)}%)
                    </span>
                    {isExtractingOutlinePaused && (
                      <span className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded font-medium">
                        ✏️ 可修改断点章节
                      </span>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {isExtractingOutlineActive ? (
                      <button
                        type="button"
                        onClick={handlePauseExtractOutlineRules}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer active:scale-95"
                      >
                        <Pause className="w-3.5 h-3.5 text-amber-600" />
                        暂停解析
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={extractingOutlineChaptersList.length === 0 || extractingOutlineCurrentIndex >= extractingOutlineChaptersList.length}
                        onClick={handleResumeExtractOutlineRules}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-200 text-white disabled:text-gray-400 border border-indigo-600 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer active:scale-95 disabled:cursor-not-allowed"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {extractingOutlineLogs.length === 0 ? "开始解析" : "断点续跑 / 继续解析"}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isExtractingOutlineActive}
                      onClick={handleRestartExtractOutlineRules}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-gray-100 disabled:opacity-40 text-gray-700 border border-gray-200 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-gray-500" />
                      重新从头开始
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-gray-200/80 rounded-full h-2 overflow-hidden">
                  <div 
                    className="bg-gradient-to-r from-indigo-500 via-indigo-600 to-emerald-500 h-2 rounded-full transition-all duration-300"
                    style={{ 
                      width: `${Math.min(100, Math.round((Math.min(extractingOutlineCurrentIndex, extractingOutlineChaptersList.length) / Math.max(1, extractingOutlineChaptersList.length)) * 100))}%` 
                    }}
                  />
                </div>

                {/* Current Chapter Indicator */}
                <div className="text-xs text-gray-600 flex items-center justify-between">
                  <span className="truncate">
                    {isExtractingOutlineActive ? (
                      <span className="flex items-center gap-1.5 text-indigo-700 font-bold">
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-indigo-600" />
                        正在分析：第 {extractingOutlineCurrentIndex + 1} 章 《{extractingOutlineChaptersList[extractingOutlineCurrentIndex]?.title || ''}》的大白话章纲...
                      </span>
                    ) : isExtractingOutlinePaused ? (
                      <span className="text-amber-750 font-bold">
                        ⏸️ 已暂停在第 {Math.min(extractingOutlineCurrentIndex + 1, extractingOutlineChaptersList.length)} 章，点击「断点续跑」即可无缝继续。
                      </span>
                    ) : extractingOutlineCurrentIndex >= extractingOutlineChaptersList.length && extractingOutlineChaptersList.length > 0 ? (
                      <span className="text-emerald-700 font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        全部 {extractingOutlineChaptersList.length} 章样本均已完成逐章解构与比对，规则已保存！
                      </span>
                    ) : (
                      <span>准备就绪，共 {extractingOutlineChaptersList.length} 个大白话章纲样本可供解构</span>
                    )}
                  </span>
                  <span className="text-[11px] text-gray-400 font-medium shrink-0 ml-2">
                    已生成字数：{extractedOutlineRuleText.length} 字
                  </span>
                </div>
              </div>

              {/* Main Split Body: Left Logs, Right Live Rules */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 overflow-hidden min-h-[360px] max-h-[50vh]">
                {/* Left: Iterative Logs (5 cols) */}
                <div className="lg:col-span-5 flex flex-col bg-slate-50/80 rounded-2xl p-3.5 border border-slate-150 overflow-hidden">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 mb-2">
                    <span className="text-xs font-bold text-slate-750 flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-indigo-600" />
                      逐章解构比对轨迹 ({extractingOutlineLogs.length}/{extractingOutlineChaptersList.length})
                    </span>
                    <span className="text-[10px] text-gray-400 font-bold">
                      每章实时分析
                    </span>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-2 pr-1 text-xs text-left">
                    {extractingOutlineLogs.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center text-gray-400 py-12 px-4 space-y-2">
                        <Sparkles className="w-6 h-6 text-indigo-300 animate-pulse" />
                        <p className="text-xs">模型正在初始化分析第一章大白话章纲...</p>
                      </div>
                    ) : (
                      extractingOutlineLogs.map((log, lIdx) => (
                        <div 
                          key={lIdx} 
                          className="bg-white rounded-xl p-2.5 border border-gray-150 flex flex-col gap-1.5 shadow-2xs hover:border-indigo-150 transition-all"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-extrabold text-gray-800 truncate">
                              第{log.chapterIndex}章: {log.chapterTitle}
                            </span>
                            <span className={cn(
                              "text-[10px] font-extrabold px-2 py-0.5 rounded-md shrink-0 border",
                              log.decision === 'INITIAL_GENERATED' ? "bg-indigo-50 text-indigo-700 border-indigo-200" :
                              log.decision === 'OPTIMIZED' ? "bg-amber-50 text-amber-700 border-amber-200" :
                              log.decision === 'FAILED' ? "bg-rose-50 text-rose-700 border-rose-200" :
                              "bg-slate-100 text-slate-600 border-slate-200"
                            )}>
                              {log.decision === 'INITIAL_GENERATED' ? '初始规则生成' :
                               log.decision === 'OPTIMIZED' ? '规则优化升级' :
                               log.decision === 'FAILED' ? '解析异常' : '维持已有规则'}
                            </span>
                          </div>
                          <p className="text-xs text-gray-600 leading-relaxed bg-slate-50/80 p-1.5 rounded-lg border border-slate-100">
                            {log.thought}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Right: Live Writing Rules Preview (7 cols) */}
                <div className="lg:col-span-7 flex flex-col bg-white rounded-2xl p-3.5 border border-gray-200 overflow-hidden text-left shadow-2xs">
                  <div className="flex items-center justify-between pb-2 border-b border-gray-100 mb-2">
                    <label className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-indigo-600" />
                      当前实时提炼的【大纲撰写规则与指导】：
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                        ⚡ 实时写入宪章
                      </span>
                      <button
                        type="button"
                        disabled={!extractedOutlineRuleText}
                        onClick={() => {
                          navigator.clipboard.writeText(extractedOutlineRuleText);
                          alert("已复制大纲撰写规则到剪贴板！");
                        }}
                        className="text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded-lg border border-indigo-200 transition-colors cursor-pointer flex items-center gap-1 disabled:opacity-40"
                      >
                        <Copy className="w-3 h-3" />
                        复制全文
                      </button>
                    </div>
                  </div>

                  <textarea
                    value={extractedOutlineRuleText}
                    onChange={(e) => {
                      setExtractedOutlineRuleText(e.target.value);
                      saveExtractedRuleToBook(e.target.value, extractingOutlineTargetRuleId);
                    }}
                    placeholder="模型逐章解构后生成的章纲撰写规则将实时呈现在此（支持随时人工修改，修改将实时保存）..."
                    className="flex-1 w-full bg-slate-50/70 border border-gray-200 rounded-xl p-3 text-xs text-gray-800 font-mono leading-relaxed outline-none resize-none focus:bg-white focus:ring-1 focus:ring-indigo-300 transition-all select-text"
                    style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
                  />
                </div>
              </div>

              {/* Footer */}
              <div className="flex justify-between items-center border-t pt-3 mt-1">
                <span className="text-xs text-emerald-700 font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>每章分析后均已实时同步写入当前书籍的「宪章 - 撰写规则」中</span>
                </span>
                <div className="flex items-center gap-2">
                  {isExtractingOutlineActive ? (
                    <button
                      type="button"
                      onClick={() => {
                        handlePauseExtractOutlineRules();
                        setIsExtractingOutlineModalOpen(false);
                      }}
                      className="px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      暂停并关闭
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsExtractingOutlineModalOpen(false)}
                      className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer"
                    >
                      完成并返回
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* AI 解构正文撰写规则 全屏/居中迭代状态与编辑弹窗 */}
      <AnimatePresence>
        {isExtractingBodyModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[130] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-5xl shadow-2xl border border-gray-100 flex flex-col gap-4 relative max-h-[90vh] overflow-hidden"
            >
              {/* Header */}
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0 shadow-xs">
                    <Sparkles className="w-5 h-5 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-gray-900 text-base flex items-center gap-2">
                      <span>正文创作哲学与行文心法 AI 解构</span>
                      {isExtractingBodyActive && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-indigo-100 text-indigo-700 animate-pulse">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>正在解构正文创作心法...</span>
                        </span>
                      )}
                      {isExtractingBodyPaused && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800">
                          <Pause className="w-3 h-3" />
                          <span>已暂停 (支持随时继续)</span>
                        </span>
                      )}
                      {!isExtractingBodyActive && !isExtractingBodyPaused && extractingBodyCurrentIndex >= extractingBodyChaptersList.length && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>已完成全部章节正文创作心法解构</span>
                        </span>
                      )}
                    </h3>
                    <p className="text-xs text-gray-500 font-medium mt-0.5">
                      💡 <strong className="text-indigo-900">直击“根”（底层写作哲学与微观博弈）：</strong>提炼文风灵魂、潜台词攻防、感知切口与从章纲铸造血肉正文的思维模型，指导后续写出同等张力与质感的高水准正文。
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {/* Action Controls: Pause / Resume / Restart */}
                  {isExtractingBodyActive ? (
                    <button
                      type="button"
                      onClick={handlePauseExtractBodyRules}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-extrabold transition-all cursor-pointer shadow-2xs active:scale-95"
                      title="暂停后续章节分析，当前规则已实时保存"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>暂停解析</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleResumeExtractBodyRules}
                      disabled={extractingBodyCurrentIndex >= extractingBodyChaptersList.length}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-extrabold transition-all cursor-pointer shadow-2xs active:scale-95 disabled:opacity-40"
                      title="继续从断点章节往后分析"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{isExtractingBodyPaused ? "继续解析 (断点续跑)" : "开始解析"}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isExtractingBodyActive}
                    onClick={handleRestartExtractBodyRules}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 hover:bg-gray-100 text-gray-700 border border-gray-200 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-40"
                    title="清空当前提炼轨迹，重新从第1章正文开始解构"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>重新开始</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (isExtractingBodyActive) {
                        handlePauseExtractBodyRules();
                      }
                      setIsExtractingBodyModalOpen(false);
                    }}
                    className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-xl transition-all cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Progress Bar & Core Objective Guidance */}
              <div className="bg-gradient-to-r from-indigo-50/90 via-slate-50 to-indigo-50/50 p-3 rounded-2xl border border-indigo-100 flex flex-col gap-2 text-left">
                <div className="flex items-center justify-between text-xs flex-wrap gap-2">
                  <div className="flex items-center gap-2 font-bold text-gray-700 flex-wrap">
                    <span>已迭代章节数：</span>
                    <div 
                      className="inline-flex items-center gap-1 bg-white border border-indigo-200 px-2 py-0.5 rounded-lg shadow-2xs"
                      title={isExtractingBodyActive ? "解析中（暂停后可手动编辑修改已迭代章节数）" : "可手动修改已迭代章节数（支持自定义断点续跑）"}
                    >
                      <span className="text-gray-400 text-xs font-medium">第</span>
                      <input 
                        type="number"
                        min="0"
                        max={extractingBodyChaptersList.length}
                        disabled={isExtractingBodyActive}
                        className="w-10 px-0.5 text-center font-mono font-black text-indigo-700 text-xs outline-none bg-transparent disabled:opacity-75"
                        value={Math.min(extractingBodyCurrentIndex, extractingBodyChaptersList.length)}
                        onChange={e => {
                          const val = Math.min(extractingBodyChaptersList.length, Math.max(0, parseInt(e.target.value) || 0));
                          setExtractingBodyCurrentIndex(val);
                          saveExtractedBodyRuleToBook(extractedBodyRuleText, extractingBodyTargetRuleId, val);
                        }}
                      />
                      <span className="text-gray-400 text-xs font-medium">/ {extractingBodyChaptersList.length} 章</span>
                    </div>
                    <span className="text-gray-400 font-normal">
                      ({Math.round((Math.min(extractingBodyCurrentIndex, extractingBodyChaptersList.length) / Math.max(1, extractingBodyChaptersList.length)) * 100)}%)
                    </span>
                    {isExtractingBodyPaused && (
                      <span className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded font-medium">
                        ✏️ 可修改断点章节
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-indigo-700 font-semibold flex items-center gap-1">
                    <Target className="w-3.5 h-3.5 text-indigo-600" />
                    <span>宗旨：指导生成同等文风质量与情绪节奏，绝非复刻原章节字句</span>
                  </div>
                </div>

                {/* Visual Progress Track */}
                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-gradient-to-r from-indigo-500 to-indigo-600 transition-all duration-300 rounded-full"
                    style={{ 
                      width: `${(Math.min(extractingBodyCurrentIndex, extractingBodyChaptersList.length) / Math.max(1, extractingBodyChaptersList.length)) * 100}%` 
                    }}
                  />
                </div>
              </div>

              {/* Main Content Area (2-Column Grid) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-[360px] max-h-[460px] overflow-hidden">
                {/* Left: Step-by-Step Analysis Logs (5 cols) */}
                <div className="lg:col-span-5 flex flex-col bg-slate-50/80 rounded-2xl p-3 border border-gray-200/80 overflow-hidden">
                  <div className="flex items-center justify-between pb-2 border-b border-gray-200/60 mb-2">
                    <span className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-indigo-600" />
                      逐章正文解析与优化轨迹
                    </span>
                    <span className="text-[10px] text-gray-400 font-bold">
                      每章实时分析
                    </span>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-2 pr-1 text-xs text-left">
                    {extractingBodyLogs.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center text-gray-400 py-12 px-4 space-y-2">
                        <Sparkles className="w-6 h-6 text-indigo-300 animate-pulse" />
                        <p className="text-xs">模型正在初始化分析第一章正文与文风基调...</p>
                      </div>
                    ) : (
                      extractingBodyLogs.map((log, lIdx) => (
                        <div 
                          key={lIdx} 
                          className="bg-white rounded-xl p-2.5 border border-gray-150 flex flex-col gap-1.5 shadow-2xs hover:border-indigo-150 transition-all"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-extrabold text-gray-800 truncate">
                              第{log.chapterIndex}章: {log.chapterTitle}
                            </span>
                            <span className={cn(
                              "text-[10px] font-extrabold px-2 py-0.5 rounded-md shrink-0 border",
                              log.decision === 'INITIAL_GENERATED' ? "bg-indigo-50 text-indigo-700 border-indigo-200" :
                              log.decision === 'OPTIMIZED' ? "bg-amber-50 text-amber-700 border-amber-200" :
                              log.decision === 'FAILED' ? "bg-rose-50 text-rose-700 border-rose-200" :
                              "bg-slate-100 text-slate-600 border-slate-200"
                            )}>
                              {log.decision === 'INITIAL_GENERATED' ? '初始正文规则生成' :
                               log.decision === 'OPTIMIZED' ? '正文规则优化升级' :
                               log.decision === 'FAILED' ? '解析异常' : '维持已有规则'}
                            </span>
                          </div>
                          <p className="text-xs text-gray-600 leading-relaxed bg-slate-50/80 p-1.5 rounded-lg border border-slate-100">
                            {log.thought}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Right: Live Writing Rules Preview (7 cols) */}
                <div className="lg:col-span-7 flex flex-col bg-white rounded-2xl p-3.5 border border-gray-200 overflow-hidden text-left shadow-2xs">
                  <div className="flex items-center justify-between pb-2 border-b border-gray-100 mb-2">
                    <label className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-indigo-600" />
                      当前实时提炼的【正文撰写规则与指导】：
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                        ⚡ 实时写入宪章
                      </span>
                      <button
                        type="button"
                        disabled={!extractedBodyRuleText}
                        onClick={() => {
                          navigator.clipboard.writeText(extractedBodyRuleText);
                          alert("已复制正文撰写规则到剪贴板！");
                        }}
                        className="text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded-lg border border-indigo-200 transition-colors cursor-pointer flex items-center gap-1 disabled:opacity-40"
                      >
                        <Copy className="w-3 h-3" />
                        复制全文
                      </button>
                    </div>
                  </div>

                  <textarea
                    value={extractedBodyRuleText}
                    onChange={(e) => {
                      setExtractedBodyRuleText(e.target.value);
                      saveExtractedBodyRuleToBook(e.target.value, extractingBodyTargetRuleId);
                    }}
                    placeholder="模型逐章解构后生成的正文撰写规则将实时呈现在此（支持随时人工修改，修改将实时保存）..."
                    className="flex-1 w-full bg-slate-50/70 border border-gray-200 rounded-xl p-3 text-xs text-gray-800 font-mono leading-relaxed outline-none resize-none focus:bg-white focus:ring-1 focus:ring-indigo-300 transition-all select-text"
                    style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
                  />
                </div>
              </div>

              {/* Footer */}
              <div className="flex justify-between items-center border-t pt-3 mt-1">
                <span className="text-xs text-emerald-700 font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>每章分析后均已实时同步写入当前书籍的「宪章 - 撰写规则」中</span>
                </span>
                <div className="flex items-center gap-2">
                  {isExtractingBodyActive ? (
                    <button
                      type="button"
                      onClick={() => {
                        handlePauseExtractBodyRules();
                        setIsExtractingBodyModalOpen(false);
                      }}
                      className="px-4 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      暂停并关闭
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsExtractingBodyModalOpen(false)}
                      className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer"
                    >
                      完成并返回
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Import Segment Outlines Modal */}
      <AnimatePresence>
        {isImportSegmentOutlineModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[85vh]"
            >
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <Upload className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">导入段纲 (支持格式如 第1～15章 / 第一段)</h3>
                    <p className="text-[10px] text-gray-400 font-medium">粘贴已整理好的段纲文本，系统将自动识别并写入段纲列表中</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsImportSegmentOutlineModalOpen(false)}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto pr-1 space-y-3 py-2 text-left">
                <label className="block text-xs font-bold text-gray-600">请粘贴已编辑好的段纲文本：</label>
                <textarea
                  className="w-full h-80 p-4 bg-gray-50 focus:bg-white border border-gray-150 focus:border-indigo-250 focus:ring-2 focus:ring-indigo-100 rounded-xl text-xs font-sans leading-relaxed outline-none transition-all resize-y text-gray-700"
                  value={importSegmentOutlineText}
                  onChange={e => setImportSegmentOutlineText(e.target.value)}
                  placeholder={`示例输入格式：\n\n第1～15章\n【核心剧情】：这里是前15章的大纲整合...\n【设定变化】：...\n【主角属性变化】：...\n【时间线】：...\n【空间线】：...\n\n第16～30章\n【核心剧情】：这里是第16～30章的大纲整合...`}
                />
                <div className="flex justify-between items-center px-1 text-[11px] text-gray-400">
                  <span>💡 提示：系统支持“第1～15章”、“第1段”等格式标识，未匹配时按顺序自动分配</span>
                  <span>已输入 {importSegmentOutlineText.length} 字</span>
                </div>
              </div>

              <div className="flex gap-2 border-t pt-3 mt-1 justify-end">
                <button 
                  onClick={() => setIsImportSegmentOutlineModalOpen(false)}
                  className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2 rounded-xl border hover:bg-gray-100 transition-colors cursor-pointer border-gray-150"
                >
                  取消
                </button>
                <button 
                  onClick={handleExecuteImportSegmentOutlines}
                  className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-5 py-2 rounded-xl border-0 transition-colors cursor-pointer shadow-sm flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  确定导入
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Convert Chapter Outlines to Segment Outline Modal */}
      <AnimatePresence>
        {isConvertChapterToSegmentModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[88vh]"
            >
              {/* Header */}
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">章纲转段纲 (每15章标准段纲提炼)</h3>
                    <p className="text-[10px] text-gray-400 font-medium">
                      严格仅读取每15章已有的章节章纲，提炼生成标准化800字段纲（核心剧情、设定变化、主角属性、时间线、空间线）
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => !isConvertingChapterToSegment && setIsConvertChapterToSegmentModalOpen(false)}
                  disabled={isConvertingChapterToSegment}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent disabled:opacity-30"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              {/* Result / Status Notice */}
              {segmentConversionResultMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 font-medium text-left whitespace-pre-line leading-relaxed">
                  {segmentConversionResultMessage}
                </div>
              )}

              {/* Progress bar when converting */}
              {isConvertingChapterToSegment && convertingSegmentProgress && (
                <div className="p-3 bg-amber-50/90 border border-amber-200 rounded-2xl text-left space-y-2 animate-pulse">
                  <div className="flex justify-between items-center text-xs font-bold text-amber-900">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 animate-spin text-amber-600" />
                      正在提炼：【{convertingSegmentProgress.segmentTitle}】
                    </span>
                    <span className="font-mono text-amber-700 font-extrabold">
                      {convertingSegmentProgress.current} / {convertingSegmentProgress.total} ({Math.round((convertingSegmentProgress.current / convertingSegmentProgress.total) * 100)}%)
                    </span>
                  </div>
                  <div className="w-full bg-amber-100 h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-amber-500 h-full rounded-full transition-all duration-300"
                      style={{ width: `${(convertingSegmentProgress.current / convertingSegmentProgress.total) * 100}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Segment Eligibility Checklist */}
              <div className="flex-1 overflow-y-auto pr-1 space-y-2 text-left max-h-60">
                <div className="flex justify-between items-center text-xs text-gray-500 font-bold px-1 pb-1">
                  <span>选择需要转换的段纲（每15章一组）：</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={isConvertingChapterToSegment}
                      onClick={() => {
                        const list = getSegmentOutlineEligibilityList();
                        const needed = list.filter(item => item.isEligible && (!item.existingOutline || item.existingOutline.trim().length < 400)).map(item => item.order);
                        setSelectedSegmentOrdersToConvert(needed);
                      }}
                      className="text-[11px] text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer disabled:opacity-40 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded"
                      title="只勾选满足15章条件但段纲尚未生成或字数不达标(<400字)的段纲"
                    >
                      全选未生成/不达标
                    </button>
                    <button
                      type="button"
                      disabled={isConvertingChapterToSegment}
                      onClick={() => {
                        const list = getSegmentOutlineEligibilityList();
                        const eligible = list.filter(item => item.isEligible).map(item => item.order);
                        setSelectedSegmentOrdersToConvert(eligible);
                      }}
                      className="text-[11px] text-gray-600 hover:text-gray-800 font-bold cursor-pointer disabled:opacity-40 bg-gray-100 hover:bg-gray-200 px-2 py-0.5 rounded"
                    >
                      全选满足条件段纲
                    </button>
                    <button
                      type="button"
                      disabled={isConvertingChapterToSegment}
                      onClick={() => setSelectedSegmentOrdersToConvert([])}
                      className="text-[11px] text-gray-400 hover:text-gray-600 font-bold cursor-pointer disabled:opacity-40 px-1 py-0.5"
                    >
                      清空选择
                    </button>
                  </div>
                </div>

                {getSegmentOutlineEligibilityList().length === 0 ? (
                  <div className="text-center py-8 text-gray-400 text-xs border border-dashed rounded-2xl">
                    当前书籍暂无任何章节，请先在章纲维度添加章节及章纲。
                  </div>
                ) : (
                  getSegmentOutlineEligibilityList().map((segItem) => {
                    const isChecked = selectedSegmentOrdersToConvert.includes(segItem.order);
                    const status = segmentConversionStatusMap[segItem.order];
                    const outlineLen = segItem.existingOutline ? segItem.existingOutline.trim().length : 0;
                    const isExpanded = expandedSegmentOrders.includes(segItem.order);

                    return (
                      <div
                        key={segItem.order}
                        className={cn(
                          "rounded-2xl border transition-all select-none overflow-hidden",
                          !segItem.isEligible 
                            ? "bg-gray-50/70 border-gray-150 opacity-80" 
                            : isChecked 
                              ? "bg-indigo-50/50 border-indigo-200" 
                              : "bg-white border-gray-150 hover:border-gray-250"
                        )}
                      >
                        <div 
                          className="p-3 flex items-center justify-between gap-3 cursor-pointer"
                          onClick={() => {
                            if (isConvertingChapterToSegment || !segItem.isEligible) return;
                            if (isChecked) {
                              setSelectedSegmentOrdersToConvert(prev => prev.filter(order => order !== segItem.order));
                            } else {
                              setSelectedSegmentOrdersToConvert(prev => [...prev, segItem.order]);
                            }
                          }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={!segItem.isEligible || isConvertingChapterToSegment}
                              onChange={() => {}} // Handled by parent container
                              className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer disabled:opacity-30"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-gray-800 truncate flex items-center gap-2">
                                <span>{segItem.title}</span>
                                <span className="text-[10px] text-gray-400 font-normal">
                                  (涵盖第 {segItem.startChapter} 章 至 第 {segItem.endChapter} 章)
                                </span>
                              </p>
                              <div className="flex items-center gap-2 mt-1 flex-wrap">
                                {segItem.isEligible ? (
                                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100 flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                    15/15 章纲齐备 (满足生成条件)
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                    仅有 {segItem.validCount}/15 章具备章纲 (不满15章不可生成)
                                  </span>
                                )}

                                {!segItem.existingOutline || outlineLen === 0 ? (
                                  <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                    段纲未生成
                                  </span>
                                ) : outlineLen < 400 ? (
                                  <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                    段纲不达标 ({outlineLen}字 / 需~800字)
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50/80 px-1.5 py-0.5 rounded border border-indigo-100/60">
                                    已有达标段纲 ({outlineLen}字)
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {/* Status tag */}
                            {status === 'processing' && (
                              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200 flex items-center gap-1 animate-pulse">
                                <Sparkles className="w-3 h-3 animate-spin" />
                                正在提炼...
                              </span>
                            )}
                            {status === 'done' && (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                已完成
                              </span>
                            )}
                            {status === 'failed' && (
                              <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-1 rounded-lg border border-rose-200">
                                提炼失败
                              </span>
                            )}

                            {/* Toggle chapter list button */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedSegmentOrders(prev => 
                                  prev.includes(segItem.order) 
                                    ? prev.filter(o => o !== segItem.order) 
                                    : [...prev, segItem.order]
                                );
                              }}
                              className="text-[11px] font-medium text-gray-500 hover:text-indigo-600 px-2 py-1 rounded-lg bg-gray-100 hover:bg-indigo-50 border border-gray-200 flex items-center gap-1 transition-colors"
                            >
                              <span>{isExpanded ? '收起每章明细' : '查看每章章纲明细'}</span>
                              <ChevronDown className={cn("w-3.5 h-3.5 transition-transform duration-200", isExpanded && "rotate-180")} />
                            </button>
                          </div>
                        </div>

                        {/* Chapter details breakdown */}
                        {isExpanded && (
                          <div className="bg-gray-50/80 border-t border-gray-150 p-3">
                            <p className="text-[11px] font-bold text-gray-600 mb-2 flex items-center gap-1">
                              <span>本段涵盖的 15 章章纲就绪状态明细：</span>
                              <span className="text-gray-400 font-normal">（如缺章可在章纲维度补充）</span>
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                              {segItem.chapters.map((ch) => (
                                <div 
                                  key={ch.order}
                                  className={cn(
                                    "p-2 rounded-xl border text-[11px] flex flex-col gap-1",
                                    ch.hasSubstantiveOutline 
                                      ? "bg-white border-emerald-200 text-gray-700 shadow-2xs" 
                                      : "bg-amber-50/40 border-amber-200 text-gray-500"
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-bold truncate text-gray-800">
                                      {ch.title}
                                    </span>
                                    {ch.hasSubstantiveOutline ? (
                                      <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50 px-1 py-0.5 rounded flex items-center gap-0.5 shrink-0">
                                        <CheckCircle2 className="w-2.5 h-2.5" />
                                        {ch.charCount}字
                                      </span>
                                    ) : (
                                      <span className="text-[9px] font-bold text-amber-600 bg-amber-50 px-1 py-0.5 rounded shrink-0">
                                        {ch.exists ? (ch.charCount > 0 ? `字数不足(${ch.charCount}字)` : '章纲为空') : '未创建'}
                                      </span>
                                    )}
                                  </div>
                                  {ch.outline && (
                                    <p className="text-[10px] text-gray-500 line-clamp-2 leading-relaxed">
                                      {ch.outline}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 border-t pt-3 mt-1 justify-between items-center">
                <span className="text-xs text-gray-500 font-medium">
                  已选择 <strong className="text-indigo-600">{selectedSegmentOrdersToConvert.length}</strong> 个可生成的段纲
                </span>

                <div className="flex gap-2">
                  <button 
                    type="button"
                    disabled={isConvertingChapterToSegment}
                    onClick={() => setIsConvertChapterToSegmentModalOpen(false)}
                    className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2 rounded-xl border hover:bg-gray-100 transition-colors cursor-pointer border-gray-150 disabled:opacity-40"
                  >
                    {segmentConversionResultMessage ? '完成并关闭' : '取消'}
                  </button>
                  <button 
                    type="button"
                    disabled={isConvertingChapterToSegment || selectedSegmentOrdersToConvert.length === 0}
                    onClick={handleStartConvertChapterToSegment}
                    className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-5 py-2 rounded-xl transition-all cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed border-0"
                  >
                    {isConvertingChapterToSegment ? (
                      <>
                        <Sparkles className="w-3.5 h-3.5 animate-spin" />
                        正在逐段提炼中...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        开始一键提炼段纲 ({selectedSegmentOrdersToConvert.length})
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Import Volume Outlines Modal */}
      <AnimatePresence>
        {isImportVolumeOutlineModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[85vh]"
            >
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <Upload className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">导入卷纲 (支持格式如 第1～90章 / 第一卷)</h3>
                    <p className="text-[10px] text-gray-400 font-medium">粘贴已整理好的卷纲文本，系统将自动识别并写入卷纲列表中</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsImportVolumeOutlineModalOpen(false)}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto pr-1 space-y-3 py-2 text-left">
                <label className="block text-xs font-bold text-gray-600">请粘贴已编辑好的卷纲文本：</label>
                <textarea
                  className="w-full h-80 p-4 bg-gray-50 focus:bg-white border border-gray-150 focus:border-indigo-250 focus:ring-2 focus:ring-indigo-100 rounded-xl text-xs font-sans leading-relaxed outline-none transition-all resize-y text-gray-700"
                  value={importVolumeOutlineText}
                  onChange={e => setImportVolumeOutlineText(e.target.value)}
                  placeholder={`示例输入格式：\n\n第1～90章\n【核心剧情】：这里是第一卷（前90章）的大纲整合...\n【设定变化】：...\n【男主属性变化】：...\n【时间线】：...\n【空间线】：...\n\n第91～180章\n【核心剧情】：这里是第二卷（第91～180章）的大纲整合...`}
                />
                <div className="flex justify-between items-center px-1 text-[11px] text-gray-400">
                  <span>💡 提示：系统支持“第1～90章”、“第1卷”等格式标识，未匹配时按顺序自动分配</span>
                  <span>已输入 {importVolumeOutlineText.length} 字</span>
                </div>
              </div>

              <div className="flex gap-2 border-t pt-3 mt-1 justify-end">
                <button 
                  onClick={() => setIsImportVolumeOutlineModalOpen(false)}
                  className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2 rounded-xl border hover:bg-gray-100 transition-colors cursor-pointer border-gray-150"
                >
                  取消
                </button>
                <button 
                  onClick={handleExecuteImportVolumeOutlines}
                  className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-5 py-2 rounded-xl border-0 transition-colors cursor-pointer shadow-sm flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  确定导入
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Import Grand Outlines Modal */}
      <AnimatePresence>
        {isImportGrandOutlineModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[85vh]"
            >
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <Upload className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">导入总纲 (支持格式如 第1～1620章 / 第一部)</h3>
                    <p className="text-[10px] text-gray-400 font-medium">粘贴已整理好的总纲文本，系统将自动识别并写入总纲列表中（每1620章对应一总纲）</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsImportGrandOutlineModalOpen(false)}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto pr-1 space-y-3 py-2 text-left">
                <label className="block text-xs font-bold text-gray-600">请粘贴已编辑好的总纲文本：</label>
                <textarea
                  className="w-full h-80 p-4 bg-gray-50 focus:bg-white border border-gray-150 focus:border-indigo-250 focus:ring-2 focus:ring-indigo-100 rounded-xl text-xs font-sans leading-relaxed outline-none transition-all resize-y text-gray-700"
                  value={importGrandOutlineText}
                  onChange={e => setImportGrandOutlineText(e.target.value)}
                  placeholder={`示例输入格式：\n\n第1～1620章\n【核心剧情】：这里是第一总纲（前1620章）的顶层宏观大纲整合...\n【设定变化】：...\n【男主属性变化】：...\n【时间线】：...\n【空间线】：...\n\n第1621～3240章\n【核心剧情】：这里是第二总纲（第1621～3240章）的大纲整合...`}
                />
                <div className="flex justify-between items-center px-1 text-[11px] text-gray-400">
                  <span>💡 提示：系统支持“第1～1620章”、“第一总纲”等格式标识，未匹配时按顺序自动分配</span>
                  <span>已输入 {importGrandOutlineText.length} 字</span>
                </div>
              </div>

              <div className="flex gap-2 border-t pt-3 mt-1 justify-end">
                <button 
                  onClick={() => setIsImportGrandOutlineModalOpen(false)}
                  className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2 rounded-xl border hover:bg-gray-100 transition-colors cursor-pointer border-gray-150"
                >
                  取消
                </button>
                <button 
                  onClick={handleExecuteImportGrandOutlines}
                  className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-5 py-2 rounded-xl border-0 transition-colors cursor-pointer shadow-sm flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  确定导入
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Convert Macro Outlines to Grand Outline Modal */}
      <AnimatePresence>
        {isConvertMacroToGrandModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[88vh]"
            >
              {/* Header */}
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">大纲转总纲 (每1620章标准总纲提炼)</h3>
                    <p className="text-[10px] text-gray-400 font-medium">
                      严格仅读取每1620章已有的3篇大纲（共18卷卷纲），提炼生成标准化1500~2000字总纲（核心剧情、设定变化、男主属性、时间线、空间线）
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => !isConvertingMacroToGrand && setIsConvertMacroToGrandModalOpen(false)}
                  disabled={isConvertingMacroToGrand}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent disabled:opacity-30"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              {/* Result / Status Notice */}
              {grandConversionResultMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 font-medium text-left whitespace-pre-line leading-relaxed">
                  {grandConversionResultMessage}
                </div>
              )}

              {/* Progress bar when converting */}
              {isConvertingMacroToGrand && convertingGrandProgress && (
                <div className="p-3 bg-amber-50/90 border border-amber-200 rounded-2xl text-left space-y-2 animate-pulse">
                  <div className="flex justify-between items-center text-xs font-bold text-amber-900">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 animate-spin text-amber-600" />
                      正在提炼：【{convertingGrandProgress.grandTitle}】
                    </span>
                    <span className="font-mono text-amber-700 font-extrabold">
                      {convertingGrandProgress.current} / {convertingGrandProgress.total} ({Math.round((convertingGrandProgress.current / convertingGrandProgress.total) * 100)}%)
                    </span>
                  </div>
                  <div className="w-full bg-amber-100 h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-amber-500 h-full rounded-full transition-all duration-300"
                      style={{ width: `${(convertingGrandProgress.current / convertingGrandProgress.total) * 100}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Grand Eligibility Checklist */}
              <div className="flex-1 overflow-y-auto pr-1 space-y-2 text-left max-h-60">
                <div className="flex justify-between items-center text-xs text-gray-500 font-bold px-1 pb-1">
                  <span>选择需要转换的总纲（每1620章一组，需满3篇大纲）：</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={isConvertingMacroToGrand}
                      onClick={() => {
                        const list = getGrandOutlineEligibilityList();
                        const needed = list.filter(item => item.isEligible && (!item.existingOutline || item.existingOutline.trim().length < 500)).map(item => item.order);
                        setSelectedGrandOrdersToConvert(needed);
                      }}
                      className="text-[11px] text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer disabled:opacity-40 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded"
                      title="只勾选满足1620章条件但总纲尚未生成或字数不达标(<500字)的总纲"
                    >
                      全选未生成/不达标
                    </button>
                    <button
                      type="button"
                      disabled={isConvertingMacroToGrand}
                      onClick={() => {
                        const list = getGrandOutlineEligibilityList();
                        const eligible = list.filter(item => item.isEligible).map(item => item.order);
                        setSelectedGrandOrdersToConvert(eligible);
                      }}
                      className="text-[11px] text-gray-600 hover:text-gray-800 font-bold cursor-pointer disabled:opacity-40 bg-gray-100 hover:bg-gray-200 px-2 py-0.5 rounded"
                    >
                      全选满足条件总纲
                    </button>
                    <button
                      type="button"
                      disabled={isConvertingMacroToGrand}
                      onClick={() => setSelectedGrandOrdersToConvert([])}
                      className="text-[11px] text-gray-400 hover:text-gray-600 font-bold cursor-pointer disabled:opacity-40 px-1 py-0.5"
                    >
                      清空选择
                    </button>
                  </div>
                </div>

                {getGrandOutlineEligibilityList().length === 0 ? (
                  <div className="text-center py-8 text-gray-400 text-xs border border-dashed rounded-2xl">
                    当前书籍暂无任何大纲，请先在大纲维度提炼或添加大纲。
                  </div>
                ) : (
                  getGrandOutlineEligibilityList().map((grandItem) => {
                    const isChecked = selectedGrandOrdersToConvert.includes(grandItem.order);
                    const status = grandConversionStatusMap[grandItem.order];
                    const outlineLen = grandItem.existingOutline ? grandItem.existingOutline.trim().length : 0;
                    const isExpanded = expandedGrandOrders.includes(grandItem.order);

                    return (
                      <div
                        key={grandItem.order}
                        className={cn(
                          "rounded-2xl border transition-all select-none overflow-hidden",
                          !grandItem.isEligible 
                            ? "bg-gray-50/70 border-gray-150 opacity-80" 
                            : isChecked 
                              ? "bg-indigo-50/50 border-indigo-200" 
                              : "bg-white border-gray-150 hover:border-gray-250"
                        )}
                      >
                        <div 
                          className="p-3 flex items-center justify-between gap-3 cursor-pointer"
                          onClick={() => {
                            if (isConvertingMacroToGrand || !grandItem.isEligible) return;
                            if (isChecked) {
                              setSelectedGrandOrdersToConvert(prev => prev.filter(order => order !== grandItem.order));
                            } else {
                              setSelectedGrandOrdersToConvert(prev => [...prev, grandItem.order]);
                            }
                          }}
                        >
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={!grandItem.isEligible || isConvertingMacroToGrand}
                              onChange={() => {}}
                              className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                            />
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-xs text-gray-800">
                                  {grandItem.title}
                                </span>
                                {grandItem.isEligible ? (
                                  <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
                                    <Check className="w-2.5 h-2.5" />
                                    大纲齐备 ({grandItem.validCount}/{grandItem.totalCount})
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold text-amber-600 bg-amber-50 border border-amber-200/80 px-1.5 py-0.5 rounded-full">
                                    大纲未满 ({grandItem.validCount}/{grandItem.totalCount})
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-gray-400 mt-0.5">
                                覆盖第 {grandItem.startChapter}～{grandItem.endChapter} 章 (共1620章)
                                {outlineLen > 0 && ` · 已有总纲约 ${outlineLen} 字`}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {status === 'processing' && (
                              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200 flex items-center gap-1 animate-pulse">
                                <Sparkles className="w-3.5 h-3.5 animate-spin" />
                                正在提炼...
                              </span>
                            )}
                            {status === 'done' && (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200 flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                已完成
                              </span>
                            )}
                            {status === 'failed' && (
                              <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-1 rounded-lg border border-rose-200">
                                提炼失败
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedGrandOrders(prev => 
                                  prev.includes(grandItem.order) 
                                    ? prev.filter(o => o !== grandItem.order) 
                                    : [...prev, grandItem.order]
                                );
                              }}
                              className="text-[11px] font-medium text-gray-500 hover:text-indigo-600 px-2 py-1 rounded-lg bg-gray-100 hover:bg-indigo-50 border border-gray-200 flex items-center gap-1 transition-colors"
                            >
                              <span>{isExpanded ? '收起每篇明细' : '查看3篇大纲明细'}</span>
                              <ChevronDown className={cn("w-3.5 h-3.5 transition-transform duration-200", isExpanded && "rotate-180")} />
                            </button>
                          </div>
                        </div>

                        {/* Breakdown of 3 macro outlines */}
                        {isExpanded && (
                          <div className="bg-gray-50/80 border-t border-gray-150 p-3">
                            <p className="text-[11px] font-bold text-gray-600 mb-2 flex items-center gap-1">
                              <span>本总纲涵盖的 3 篇大纲就绪状态明细：</span>
                              <span className="text-gray-400 font-normal">（需全部齐备才可提炼总纲）</span>
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              {grandItem.macros.map((ma) => (
                                <div 
                                  key={ma.order}
                                  className={cn(
                                    "p-2 rounded-xl border text-[11px] flex flex-col gap-1",
                                    ma.hasSubstantiveOutline 
                                      ? "bg-white border-emerald-200 text-gray-700 shadow-2xs" 
                                      : "bg-amber-50/40 border-amber-200 text-gray-500"
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-bold truncate text-gray-800">
                                      {ma.title}
                                    </span>
                                    {ma.hasSubstantiveOutline ? (
                                      <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50 px-1 py-0.5 rounded flex items-center gap-0.5 shrink-0">
                                        <CheckCircle2 className="w-2.5 h-2.5" />
                                        {ma.charCount}字
                                      </span>
                                    ) : (
                                      <span className="text-[9px] font-bold text-amber-600 bg-amber-50 px-1 py-0.5 rounded shrink-0">
                                        {ma.exists ? (ma.charCount > 0 ? `字数不足(${ma.charCount}字)` : '大纲为空') : '未创建'}
                                      </span>
                                    )}
                                  </div>
                                  {ma.outline && (
                                    <p className="text-[10px] text-gray-500 line-clamp-2 leading-relaxed">
                                      {ma.outline}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 border-t pt-3 mt-1 justify-between items-center">
                <span className="text-xs text-gray-500 font-medium">
                  已选择 <strong className="text-indigo-600">{selectedGrandOrdersToConvert.length}</strong> 个可生成的总纲
                </span>

                <div className="flex gap-2">
                  <button 
                    type="button"
                    disabled={isConvertingMacroToGrand}
                    onClick={() => setIsConvertMacroToGrandModalOpen(false)}
                    className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2 rounded-xl border hover:bg-gray-100 transition-colors cursor-pointer border-gray-150 disabled:opacity-40"
                  >
                    {grandConversionResultMessage ? '完成并关闭' : '取消'}
                  </button>
                  <button 
                    type="button"
                    disabled={isConvertingMacroToGrand || selectedGrandOrdersToConvert.length === 0}
                    onClick={handleStartConvertMacroToGrand}
                    className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-5 py-2 rounded-xl transition-all cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed border-0"
                  >
                    {isConvertingMacroToGrand ? (
                      <>
                        <Sparkles className="w-3.5 h-3.5 animate-spin" />
                        正在逐纲提炼中...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        开始一键提炼总纲 ({selectedGrandOrdersToConvert.length})
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Import Macro Outlines Modal */}
      <AnimatePresence>
        {isImportMacroOutlineModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[85vh]"
            >
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <Upload className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">导入大纲 (支持格式如 第1～540章 / 第一篇)</h3>
                    <p className="text-[10px] text-gray-400 font-medium">粘贴已整理好的大纲文本，系统将自动识别并写入大纲列表中（每540章对应一大纲）</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsImportMacroOutlineModalOpen(false)}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto pr-1 space-y-3 py-2 text-left">
                <label className="block text-xs font-bold text-gray-600">请粘贴已编辑好的大纲文本：</label>
                <textarea
                  className="w-full h-80 p-4 bg-gray-50 focus:bg-white border border-gray-150 focus:border-indigo-250 focus:ring-2 focus:ring-indigo-100 rounded-xl text-xs font-sans leading-relaxed outline-none transition-all resize-y text-gray-700"
                  value={importMacroOutlineText}
                  onChange={e => setImportMacroOutlineText(e.target.value)}
                  placeholder={`示例输入格式：\n\n第1～540章\n【核心剧情】：这里是第一大纲（前540章）的大纲整合...\n【设定变化】：...\n【男主属性变化】：...\n【时间线】：...\n【空间线】：...\n\n第541～1080章\n【核心剧情】：这里是第二大纲（第541～1080章）的大纲整合...`}
                />
                <div className="flex justify-between items-center px-1 text-[11px] text-gray-400">
                  <span>💡 提示：系统支持“第1～540章”、“第一篇”等格式标识，未匹配时按顺序自动分配</span>
                  <span>已输入 {importMacroOutlineText.length} 字</span>
                </div>
              </div>

              <div className="flex gap-2 border-t pt-3 mt-1 justify-end">
                <button 
                  onClick={() => setIsImportMacroOutlineModalOpen(false)}
                  className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2 rounded-xl border hover:bg-gray-100 transition-colors cursor-pointer border-gray-150"
                >
                  取消
                </button>
                <button 
                  onClick={handleExecuteImportMacroOutlines}
                  className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-5 py-2 rounded-xl border-0 transition-colors cursor-pointer shadow-sm flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  确定导入
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Convert Volume Outlines to Macro Outline Modal */}
      <AnimatePresence>
        {isConvertVolumeToMacroModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[88vh]"
            >
              {/* Header */}
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">卷纲转大纲 (每540章标准大纲提炼)</h3>
                    <p className="text-[10px] text-gray-400 font-medium">
                      严格仅读取每540章已有的6卷卷纲，提炼生成标准化1200~1500字大纲（核心剧情、设定变化、男主属性、时间线、空间线）
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => !isConvertingVolumeToMacro && setIsConvertVolumeToMacroModalOpen(false)}
                  disabled={isConvertingVolumeToMacro}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent disabled:opacity-30"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              {/* Result / Status Notice */}
              {macroConversionResultMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 font-medium text-left whitespace-pre-line leading-relaxed">
                  {macroConversionResultMessage}
                </div>
              )}

              {/* Progress bar when converting */}
              {isConvertingVolumeToMacro && convertingMacroProgress && (
                <div className="p-3 bg-amber-50/90 border border-amber-200 rounded-2xl text-left space-y-2 animate-pulse">
                  <div className="flex justify-between items-center text-xs font-bold text-amber-900">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 animate-spin text-amber-600" />
                      正在提炼：【{convertingMacroProgress.macroTitle}】
                    </span>
                    <span className="font-mono text-amber-700 font-extrabold">
                      {convertingMacroProgress.current} / {convertingMacroProgress.total} ({Math.round((convertingMacroProgress.current / convertingMacroProgress.total) * 100)}%)
                    </span>
                  </div>
                  <div className="w-full bg-amber-100 h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-amber-500 h-full rounded-full transition-all duration-300"
                      style={{ width: `${(convertingMacroProgress.current / convertingMacroProgress.total) * 100}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Macro Eligibility Checklist */}
              <div className="flex-1 overflow-y-auto pr-1 space-y-2 text-left max-h-60">
                <div className="flex justify-between items-center text-xs text-gray-500 font-bold px-1 pb-1">
                  <span>选择需要转换的大纲（每540章一组，需满6卷卷纲）：</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={isConvertingVolumeToMacro}
                      onClick={() => {
                        const list = getMacroOutlineEligibilityList();
                        const needed = list.filter(item => item.isEligible && (!item.existingOutline || item.existingOutline.trim().length < 500)).map(item => item.order);
                        setSelectedMacroOrdersToConvert(needed);
                      }}
                      className="text-[11px] text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer disabled:opacity-40 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded"
                      title="只勾选满足540章条件但大纲尚未生成或字数不达标(<500字)的大纲"
                    >
                      全选未生成/不达标
                    </button>
                    <button
                      type="button"
                      disabled={isConvertingVolumeToMacro}
                      onClick={() => {
                        const list = getMacroOutlineEligibilityList();
                        const eligible = list.filter(item => item.isEligible).map(item => item.order);
                        setSelectedMacroOrdersToConvert(eligible);
                      }}
                      className="text-[11px] text-gray-600 hover:text-gray-800 font-bold cursor-pointer disabled:opacity-40 bg-gray-100 hover:bg-gray-200 px-2 py-0.5 rounded"
                    >
                      全选满足条件大纲
                    </button>
                    <button
                      type="button"
                      disabled={isConvertingVolumeToMacro}
                      onClick={() => setSelectedMacroOrdersToConvert([])}
                      className="text-[11px] text-gray-400 hover:text-gray-600 font-bold cursor-pointer disabled:opacity-40 px-1 py-0.5"
                    >
                      清空选择
                    </button>
                  </div>
                </div>

                {getMacroOutlineEligibilityList().length === 0 ? (
                  <div className="text-center py-8 text-gray-400 text-xs border border-dashed rounded-2xl">
                    当前书籍暂无任何卷纲，请先在卷纲维度添加或提炼卷纲。
                  </div>
                ) : (
                  getMacroOutlineEligibilityList().map((macroItem) => {
                    const isChecked = selectedMacroOrdersToConvert.includes(macroItem.order);
                    const status = macroConversionStatusMap[macroItem.order];
                    const outlineLen = macroItem.existingOutline ? macroItem.existingOutline.trim().length : 0;
                    const isExpanded = expandedMacroOrders.includes(macroItem.order);

                    return (
                      <div
                        key={macroItem.order}
                        className={cn(
                          "rounded-2xl border transition-all select-none overflow-hidden",
                          !macroItem.isEligible 
                            ? "bg-gray-50/70 border-gray-150 opacity-80" 
                            : isChecked 
                              ? "bg-indigo-50/50 border-indigo-200" 
                              : "bg-white border-gray-150 hover:border-gray-250"
                        )}
                      >
                        <div 
                          className="p-3 flex items-center justify-between gap-3 cursor-pointer"
                          onClick={() => {
                            if (isConvertingVolumeToMacro || !macroItem.isEligible) return;
                            if (isChecked) {
                              setSelectedMacroOrdersToConvert(prev => prev.filter(order => order !== macroItem.order));
                            } else {
                              setSelectedMacroOrdersToConvert(prev => [...prev, macroItem.order]);
                            }
                          }}
                        >
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={!macroItem.isEligible || isConvertingVolumeToMacro}
                              onChange={() => {}}
                              className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                            />
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-xs text-gray-800">
                                  {macroItem.title}
                                </span>
                                {macroItem.isEligible ? (
                                  <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
                                    <Check className="w-2.5 h-2.5" />
                                    卷纲齐备 ({macroItem.validCount}/{macroItem.totalCount})
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold text-amber-600 bg-amber-50 border border-amber-200/80 px-1.5 py-0.5 rounded-full">
                                    卷纲未满 ({macroItem.validCount}/{macroItem.totalCount})
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-gray-400 mt-0.5">
                                覆盖第 {macroItem.startChapter}～{macroItem.endChapter} 章 (共540章)
                                {outlineLen > 0 && ` · 已有大纲约 ${outlineLen} 字`}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {status === 'processing' && (
                              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200 flex items-center gap-1 animate-pulse">
                                <Sparkles className="w-3.5 h-3.5 animate-spin" />
                                正在提炼...
                              </span>
                            )}
                            {status === 'done' && (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200 flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                已完成
                              </span>
                            )}
                            {status === 'failed' && (
                              <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-1 rounded-lg border border-rose-200">
                                提炼失败
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedMacroOrders(prev => 
                                  prev.includes(macroItem.order) 
                                    ? prev.filter(o => o !== macroItem.order) 
                                    : [...prev, macroItem.order]
                                );
                              }}
                              className="text-[11px] font-medium text-gray-500 hover:text-indigo-600 px-2 py-1 rounded-lg bg-gray-100 hover:bg-indigo-50 border border-gray-200 flex items-center gap-1 transition-colors"
                            >
                              <span>{isExpanded ? '收起每卷明细' : '查看6卷卷纲明细'}</span>
                              <ChevronDown className={cn("w-3.5 h-3.5 transition-transform duration-200", isExpanded && "rotate-180")} />
                            </button>
                          </div>
                        </div>

                        {/* Breakdown of 6 volumes */}
                        {isExpanded && (
                          <div className="bg-gray-50/80 border-t border-gray-150 p-3">
                            <p className="text-[11px] font-bold text-gray-600 mb-2 flex items-center gap-1">
                              <span>本大纲涵盖的 6 卷卷纲就绪状态明细：</span>
                              <span className="text-gray-400 font-normal">（需全部齐备才可提炼大纲）</span>
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                              {macroItem.volumes.map((vol) => (
                                <div 
                                  key={vol.order}
                                  className={cn(
                                    "p-2 rounded-xl border text-[11px] flex flex-col gap-1",
                                    vol.hasSubstantiveOutline 
                                      ? "bg-white border-emerald-200 text-gray-700 shadow-2xs" 
                                      : "bg-amber-50/40 border-amber-200 text-gray-500"
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-bold truncate text-gray-800">
                                      {vol.title}
                                    </span>
                                    {vol.hasSubstantiveOutline ? (
                                      <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50 px-1 py-0.5 rounded flex items-center gap-0.5 shrink-0">
                                        <CheckCircle2 className="w-2.5 h-2.5" />
                                        {vol.charCount}字
                                      </span>
                                    ) : (
                                      <span className="text-[9px] font-bold text-amber-600 bg-amber-50 px-1 py-0.5 rounded shrink-0">
                                        {vol.exists ? (vol.charCount > 0 ? `字数不足(${vol.charCount}字)` : '卷纲为空') : '未创建'}
                                      </span>
                                    )}
                                  </div>
                                  {vol.outline && (
                                    <p className="text-[10px] text-gray-500 line-clamp-2 leading-relaxed">
                                      {vol.outline}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 border-t pt-3 mt-1 justify-between items-center">
                <span className="text-xs text-gray-500 font-medium">
                  已选择 <strong className="text-indigo-600">{selectedMacroOrdersToConvert.length}</strong> 个可生成的大纲
                </span>

                <div className="flex gap-2">
                  <button 
                    type="button"
                    disabled={isConvertingVolumeToMacro}
                    onClick={() => setIsConvertVolumeToMacroModalOpen(false)}
                    className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2 rounded-xl border hover:bg-gray-100 transition-colors cursor-pointer border-gray-150 disabled:opacity-40"
                  >
                    {macroConversionResultMessage ? '完成并关闭' : '取消'}
                  </button>
                  <button 
                    type="button"
                    disabled={isConvertingVolumeToMacro || selectedMacroOrdersToConvert.length === 0}
                    onClick={handleStartConvertVolumeToMacro}
                    className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-5 py-2 rounded-xl transition-all cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed border-0"
                  >
                    {isConvertingVolumeToMacro ? (
                      <>
                        <Sparkles className="w-3.5 h-3.5 animate-spin" />
                        正在逐纲提炼中...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        开始一键提炼大纲 ({selectedMacroOrdersToConvert.length})
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Convert Segment Outlines to Volume Outline Modal */}
      <AnimatePresence>
        {isConvertSegmentToVolumeModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[120] p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[88vh]"
            >
              {/* Header */}
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm">段纲转卷纲 (每90章标准卷纲提炼)</h3>
                    <p className="text-[10px] text-gray-400 font-medium">
                      严格仅读取每90章已有的6段段纲，提炼生成标准化1000字卷纲（核心剧情、设定变化、男主属性、时间线、空间线）
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => !isConvertingSegmentToVolume && setIsConvertSegmentToVolumeModalOpen(false)}
                  disabled={isConvertingSegmentToVolume}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent disabled:opacity-30"
                >
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>

              {/* Result / Status Notice */}
              {volumeConversionResultMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 font-medium text-left whitespace-pre-line leading-relaxed">
                  {volumeConversionResultMessage}
                </div>
              )}

              {/* Progress bar when converting */}
              {isConvertingSegmentToVolume && convertingVolumeProgress && (
                <div className="p-3 bg-amber-50/90 border border-amber-200 rounded-2xl text-left space-y-2 animate-pulse">
                  <div className="flex justify-between items-center text-xs font-bold text-amber-900">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 animate-spin text-amber-600" />
                      正在提炼：【{convertingVolumeProgress.volumeTitle}】
                    </span>
                    <span className="font-mono text-amber-700 font-extrabold">
                      {convertingVolumeProgress.current} / {convertingVolumeProgress.total} ({Math.round((convertingVolumeProgress.current / convertingVolumeProgress.total) * 100)}%)
                    </span>
                  </div>
                  <div className="w-full bg-amber-100 h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-amber-500 h-full rounded-full transition-all duration-300"
                      style={{ width: `${(convertingVolumeProgress.current / convertingVolumeProgress.total) * 100}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Volume Eligibility Checklist */}
              <div className="flex-1 overflow-y-auto pr-1 space-y-2 text-left max-h-60">
                <div className="flex justify-between items-center text-xs text-gray-500 font-bold px-1 pb-1">
                  <span>选择需要转换的卷纲（每90章一组，需满6段段纲）：</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={isConvertingSegmentToVolume}
                      onClick={() => {
                        const list = getVolumeOutlineEligibilityList();
                        const needed = list.filter(item => item.isEligible && (!item.existingOutline || item.existingOutline.trim().length < 500)).map(item => item.order);
                        setSelectedVolumeOrdersToConvert(needed);
                      }}
                      className="text-[11px] text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer disabled:opacity-40 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded"
                      title="只勾选满足90章条件但卷纲尚未生成或字数不达标(<500字)的卷纲"
                    >
                      全选未生成/不达标
                    </button>
                    <button
                      type="button"
                      disabled={isConvertingSegmentToVolume}
                      onClick={() => {
                        const list = getVolumeOutlineEligibilityList();
                        const eligible = list.filter(item => item.isEligible).map(item => item.order);
                        setSelectedVolumeOrdersToConvert(eligible);
                      }}
                      className="text-[11px] text-gray-600 hover:text-gray-800 font-bold cursor-pointer disabled:opacity-40 bg-gray-100 hover:bg-gray-200 px-2 py-0.5 rounded"
                    >
                      全选满足条件卷纲
                    </button>
                    <button
                      type="button"
                      disabled={isConvertingSegmentToVolume}
                      onClick={() => setSelectedVolumeOrdersToConvert([])}
                      className="text-[11px] text-gray-400 hover:text-gray-600 font-bold cursor-pointer disabled:opacity-40 px-1 py-0.5"
                    >
                      清空选择
                    </button>
                  </div>
                </div>

                {getVolumeOutlineEligibilityList().length === 0 ? (
                  <div className="text-center py-8 text-gray-400 text-xs border border-dashed rounded-2xl">
                    当前书籍暂无任何段纲，请先在段纲维度添加段纲。
                  </div>
                ) : (
                  getVolumeOutlineEligibilityList().map((volItem) => {
                    const isChecked = selectedVolumeOrdersToConvert.includes(volItem.order);
                    const status = volumeConversionStatusMap[volItem.order];
                    const outlineLen = volItem.existingOutline ? volItem.existingOutline.trim().length : 0;
                    const isExpanded = expandedVolumeOrders.includes(volItem.order);

                    return (
                      <div
                        key={volItem.order}
                        className={cn(
                          "rounded-2xl border transition-all select-none overflow-hidden",
                          !volItem.isEligible 
                            ? "bg-gray-50/70 border-gray-150 opacity-80" 
                            : isChecked 
                              ? "bg-indigo-50/50 border-indigo-200" 
                              : "bg-white border-gray-150 hover:border-gray-250"
                        )}
                      >
                        <div 
                          className="p-3 flex items-center justify-between gap-3 cursor-pointer"
                          onClick={() => {
                            if (isConvertingSegmentToVolume || !volItem.isEligible) return;
                            if (isChecked) {
                              setSelectedVolumeOrdersToConvert(prev => prev.filter(order => order !== volItem.order));
                            } else {
                              setSelectedVolumeOrdersToConvert(prev => [...prev, volItem.order]);
                            }
                          }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={!volItem.isEligible || isConvertingSegmentToVolume}
                              onChange={() => {}} // Handled by parent container
                              className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer disabled:opacity-30"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-gray-800 truncate flex items-center gap-2">
                                <span>{volItem.title}</span>
                                <span className="text-[10px] text-gray-400 font-normal">
                                  (涵盖第 {volItem.startChapter} 章 至 第 {volItem.endChapter} 章)
                                </span>
                              </p>
                              <div className="flex items-center gap-2 mt-1 flex-wrap">
                                {volItem.isEligible ? (
                                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100 flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                    6/6 段纲齐备 (满90章，满足生成条件)
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                    仅有 {volItem.validCount}/6 段具备段纲 (未满90章不可生成)
                                  </span>
                                )}

                                {!volItem.existingOutline || outlineLen === 0 ? (
                                  <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                    卷纲未生成
                                  </span>
                                ) : outlineLen < 500 ? (
                                  <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                    卷纲不达标 ({outlineLen}字 / 需~1000字)
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50/80 px-1.5 py-0.5 rounded border border-indigo-100/60">
                                    已有达标卷纲 ({outlineLen}字)
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {/* Status tag */}
                            {status === 'processing' && (
                              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200 flex items-center gap-1 animate-pulse">
                                <Sparkles className="w-3 h-3 animate-spin" />
                                正在提炼...
                              </span>
                            )}
                            {status === 'done' && (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                已完成
                              </span>
                            )}
                            {status === 'failed' && (
                              <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-1 rounded-lg border border-rose-200">
                                提炼失败
                              </span>
                            )}

                            {/* Toggle segment list button */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedVolumeOrders(prev => 
                                  prev.includes(volItem.order) 
                                    ? prev.filter(o => o !== volItem.order) 
                                    : [...prev, volItem.order]
                                );
                              }}
                              className="text-[11px] font-medium text-gray-500 hover:text-indigo-600 px-2 py-1 rounded-lg bg-gray-100 hover:bg-indigo-50 border border-gray-200 flex items-center gap-1 transition-colors"
                            >
                              <span>{isExpanded ? '收起每段明细' : '查看每段段纲明细'}</span>
                              <ChevronDown className={cn("w-3.5 h-3.5 transition-transform duration-200", isExpanded && "rotate-180")} />
                            </button>
                          </div>
                        </div>

                        {/* Segment details breakdown */}
                        {isExpanded && (
                          <div className="bg-gray-50/80 border-t border-gray-150 p-3">
                            <p className="text-[11px] font-bold text-gray-600 mb-2 flex items-center gap-1">
                              <span>本卷涵盖的 6 段段纲就绪状态明细：</span>
                              <span className="text-gray-400 font-normal">（需全部齐备才可提炼卷纲）</span>
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                              {volItem.segments.map((seg) => (
                                <div 
                                  key={seg.order}
                                  className={cn(
                                    "p-2 rounded-xl border text-[11px] flex flex-col gap-1",
                                    seg.hasSubstantiveOutline 
                                      ? "bg-white border-emerald-200 text-gray-700 shadow-2xs" 
                                      : "bg-amber-50/40 border-amber-200 text-gray-500"
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-bold truncate text-gray-800">
                                      {seg.title}
                                    </span>
                                    {seg.hasSubstantiveOutline ? (
                                      <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50 px-1 py-0.5 rounded flex items-center gap-0.5 shrink-0">
                                        <CheckCircle2 className="w-2.5 h-2.5" />
                                        {seg.charCount}字
                                      </span>
                                    ) : (
                                      <span className="text-[9px] font-bold text-amber-600 bg-amber-50 px-1 py-0.5 rounded shrink-0">
                                        {seg.exists ? (seg.charCount > 0 ? `字数不足(${seg.charCount}字)` : '段纲为空') : '未创建'}
                                      </span>
                                    )}
                                  </div>
                                  {seg.outline && (
                                    <p className="text-[10px] text-gray-500 line-clamp-2 leading-relaxed">
                                      {seg.outline}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 border-t pt-3 mt-1 justify-between items-center">
                <span className="text-xs text-gray-500 font-medium">
                  已选择 <strong className="text-indigo-600">{selectedVolumeOrdersToConvert.length}</strong> 个可生成的卷纲
                </span>

                <div className="flex gap-2">
                  <button 
                    type="button"
                    disabled={isConvertingSegmentToVolume}
                    onClick={() => setIsConvertSegmentToVolumeModalOpen(false)}
                    className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2 rounded-xl border hover:bg-gray-100 transition-colors cursor-pointer border-gray-150 disabled:opacity-40"
                  >
                    {volumeConversionResultMessage ? '完成并关闭' : '取消'}
                  </button>
                  <button 
                    type="button"
                    disabled={isConvertingSegmentToVolume || selectedVolumeOrdersToConvert.length === 0}
                    onClick={handleStartConvertSegmentToVolume}
                    className="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-5 py-2 rounded-xl transition-all cursor-pointer shadow-sm flex items-center gap-1.5 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed border-0"
                  >
                    {isConvertingSegmentToVolume ? (
                      <>
                        <Sparkles className="w-3.5 h-3.5 animate-spin" />
                        正在逐卷提炼中...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        开始一键提炼卷纲 ({selectedVolumeOrdersToConvert.length})
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}

        {/* Export Selection Modal */}
        {isExportModalOpen && book && (
          <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[90vh] overflow-y-auto"
            >
              {/* Header */}
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-indigo-50 flex items-center justify-center shrink-0 border border-indigo-100/80">
                    <Download className="w-5 h-5 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-base">导出作品与内容</h3>
                    <p className="text-xs text-gray-400 font-medium">
                      请选择您需要的导出类型与内容范围
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsExportModalOpen(false)}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent text-gray-400 hover:text-gray-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 3 Option Cards */}
              <div className="space-y-3.5 text-left py-1">
                {/* Option 1: 导出全书 */}
                <button
                  type="button"
                  onClick={handleExportFullBook}
                  className="w-full text-left p-4 rounded-2xl border border-gray-200 hover:border-indigo-500 hover:bg-indigo-50/20 hover:shadow-md transition-all group flex items-start gap-4 cursor-pointer bg-white"
                >
                  <div className="w-11 h-11 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0 group-hover:bg-indigo-600 transition-colors mt-0.5">
                    <BookOpen className="w-5 h-5 text-indigo-600 group-hover:text-white transition-colors" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h4 className="text-sm font-black text-gray-800 group-hover:text-indigo-600 transition-colors">
                        1. 导出全书 (完整企划及正文)
                      </h4>
                      <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-100 shrink-0">
                        全量备份
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 leading-relaxed mb-2">
                      包含核心宪章、角色人设、设定卡片、撰写规则、剧情主支、全书/卷/段/章详细大纲、大纲草稿、所有正文以及系统导入恢复元数据。
                    </p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md font-medium">全设定</span>
                      <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md font-medium">阶梯大纲</span>
                      <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md font-medium">全部正文 ({(book.chapters || []).length}章)</span>
                      <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md font-medium">支持重新导入</span>
                    </div>
                  </div>
                </button>

                {/* Option 2: 导出正文 */}
                <button
                  type="button"
                  onClick={handleExportBodyOnly}
                  className="w-full text-left p-4 rounded-2xl border border-gray-200 hover:border-emerald-500 hover:bg-emerald-50/20 hover:shadow-md transition-all group flex items-start gap-4 cursor-pointer bg-white"
                >
                  <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0 group-hover:bg-emerald-600 transition-colors mt-0.5">
                    <FileText className="w-5 h-5 text-emerald-600 group-hover:text-white transition-colors" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h4 className="text-sm font-black text-gray-800 group-hover:text-emerald-600 transition-colors">
                        2. 导出正文 (纯章节正文合集)
                      </h4>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100 shrink-0">
                        纯享阅读
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 leading-relaxed mb-2">
                      仅提取全书已有章节的正文内容，按第1章到最新章顺序排版，去除大纲和设定说明，纯净排版，方便校对与阅读。
                    </p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md font-bold">共 {(book.chapters || []).length} 章节</span>
                      <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md font-medium">纯文本 TXT</span>
                      <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md font-medium">分章排版清晰</span>
                    </div>
                  </div>
                </button>

                {/* Option 3: 前文摘要 */}
                {(() => {
                  const summaryInfo = getStorySummaryData();
                  return (
                    <button
                      type="button"
                      onClick={handleExportStorySummary}
                      className="w-full text-left p-4 rounded-2xl border border-gray-200 hover:border-amber-500 hover:bg-amber-50/20 hover:shadow-md transition-all group flex items-start gap-4 cursor-pointer bg-white"
                    >
                      <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center shrink-0 group-hover:bg-amber-600 transition-colors mt-0.5">
                        <Sparkles className="w-5 h-5 text-amber-600 group-hover:text-white transition-colors" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <h4 className="text-sm font-black text-gray-800 group-hover:text-amber-700 transition-colors">
                            3. 前文摘要 (核心骨架与阶梯大纲)
                          </h4>
                          <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 shrink-0">
                            智能阶梯提取
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 leading-relaxed mb-2">
                          智能程序化提取全书核心上下文骨架：<strong>核心宪章 + 卷纲 + 未被卷纲覆盖的段纲 + 未被卷纲和段纲覆盖的章纲 + 最后一章达标正文（字数≥1000字）</strong>。
                        </p>
                        
                        {/* Summary extraction badges */}
                        <div className="bg-amber-50/70 p-2.5 rounded-xl border border-amber-150 text-[11px] text-amber-900 space-y-1">
                          <div className="flex items-center gap-1 font-bold">
                            <span>📌 提取范围详情：</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10px] text-amber-800/90">
                            <div>• 核心宪章：{book.constitution ? '已包含' : '暂无'}</div>
                            <div>• 卷纲：{summaryInfo.stats.volumeCount} 卷 ({summaryInfo.stats.volumeRanges.join(', ') || '无'})</div>
                            <div>• 未覆盖段纲：{summaryInfo.stats.segmentCount} 段 ({summaryInfo.stats.segmentRanges.join(', ') || '无'})</div>
                            <div>• 未覆盖章纲：{summaryInfo.stats.chapterCount} 章 ({summaryInfo.stats.chapterRangeStr})</div>
                            <div className="col-span-full">• 最后一章达标正文：{summaryInfo.stats.lastQualifiedChapterTitle}</div>
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })()}

                {/* Option 4: 导出压缩包 */}
                <button
                  type="button"
                  onClick={() => {
                    setIsExportModalOpen(false);
                    setIsZipExportModalOpen(true);
                  }}
                  className="w-full text-left p-4 rounded-2xl border border-gray-200 hover:border-purple-500 hover:bg-purple-50/20 hover:shadow-md transition-all group flex items-start gap-4 cursor-pointer bg-white"
                >
                  <div className="w-11 h-11 rounded-2xl bg-purple-50 border border-purple-100 flex items-center justify-center shrink-0 group-hover:bg-purple-600 transition-colors mt-0.5">
                    <Archive className="w-5 h-5 text-purple-600 group-hover:text-white transition-colors" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h4 className="text-sm font-black text-gray-800 group-hover:text-purple-600 transition-colors">
                        4. 导出全书压缩包 (分层目录与纯文本归档)
                      </h4>
                      <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-100 shrink-0">
                        ZIP 压缩包
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 leading-relaxed mb-2">
                      按书名打包为 ZIP 压缩包，内含「宪章」、「大纲」、「正文」三大顶级文件夹。每个界面文本框均独立存储为纯文本 (.txt) 文件，层级清晰规范。
                    </p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] text-purple-700 bg-purple-50 px-2 py-0.5 rounded-md font-bold">以书名命名 .zip</span>
                      <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md font-medium">宪章细分子目录</span>
                      <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md font-medium">大纲6大维度文件夹</span>
                      <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md font-medium">正文单章标题 txt</span>
                    </div>
                  </div>
                </button>
              </div>

              {/* Footer */}
              <div className="flex justify-end border-t pt-3 mt-1">
                <button
                  type="button"
                  onClick={() => setIsExportModalOpen(false)}
                  className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2 rounded-xl border border-gray-150 hover:bg-gray-100 transition-colors cursor-pointer"
                >
                  关闭
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Download Zip Confirmation & Preview Modal */}
        {isZipExportModalOpen && book && (
          <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-gray-105 flex flex-col gap-4 relative max-h-[90vh] overflow-y-auto"
            >
              {/* Header */}
              <div className="flex justify-between items-center border-b pb-3 text-left">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-purple-50 flex items-center justify-center shrink-0 border border-purple-100">
                    <Archive className="w-5 h-5 text-purple-600" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-base">下载全书资料压缩包</h3>
                    <p className="text-xs text-gray-400 font-medium">
                      将整部作品打包为结构化 ZIP 压缩包下载到本地
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => !isGeneratingZip && setIsZipExportModalOpen(false)}
                  disabled={isGeneratingZip}
                  className="p-1.5 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-0 bg-transparent text-gray-400 hover:text-gray-600 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Archive Name Card */}
              <div className="bg-gradient-to-r from-purple-50 via-indigo-50/40 to-slate-50 p-4 rounded-2xl border border-purple-100/80 flex items-center justify-between gap-3 text-left">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-sm font-bold text-xs">
                    ZIP
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-black text-gray-900 truncate flex items-center gap-1.5">
                      <span>《{book.title}》.zip</span>
                    </div>
                    <p className="text-xs text-gray-500 font-medium mt-0.5">
                      以书名命名，内含「宪章」、「大纲」、「正文」三大文件夹
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-extrabold text-purple-700 bg-purple-100/80 px-2.5 py-1 rounded-full shrink-0 border border-purple-200">
                  纯文本 .txt 格式
                </span>
              </div>

              {/* Directory Structure Visualization */}
              <div className="space-y-2 text-left">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                    <FolderTree className="w-4 h-4 text-purple-600" />
                    压缩包目录结构预览
                  </span>
                  <span className="text-[11px] text-gray-400 font-medium">
                    每个界面文本框均独立存储为 TXT 文件
                  </span>
                </div>

                <div className="bg-slate-50 rounded-2xl p-4 border border-gray-200/80 space-y-3 font-mono text-xs max-h-60 overflow-y-auto select-text leading-relaxed">
                  {/* Folder 1: 宪章 */}
                  <div className="space-y-1">
                    <div className="font-bold text-indigo-700 flex items-center gap-1.5">
                      <Folder className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>📁 宪章/</span>
                      <span className="text-[10px] text-gray-400 font-sans font-normal">(按界面文本框细分文件夹)</span>
                    </div>
                    <div className="pl-5 space-y-0.5 text-gray-600 text-[11px] font-sans">
                      <div>├─ 📁 核心宪章/ <span className="text-gray-400">(核心宪章.txt, 核心宪章作者声明.txt)</span></div>
                      <div>├─ 📁 设定/ <span className="text-gray-400">(共 {(book.settingsCards || []).length} 个细化设定卡片 txt)</span></div>
                      <div>├─ 📁 人设/ <span className="text-gray-400">(共 {(book.characters || []).length} 个角色人设卡片 txt)</span></div>
                      <div>├─ 📁 物品/ <span className="text-gray-400">(共 {(book.items || []).length} 个物品道具卡片 txt)</span></div>
                      <div>├─ 📁 剧情主支/ <span className="text-gray-400">(主线剧情.txt, 共 {(book.subPlots || []).length} 个支线 txt)</span></div>
                      <div>├─ 📁 撰写规则/ <span className="text-gray-400">(大纲撰写规则.txt, 正文撰写规则.txt)</span></div>
                      <div>├─ 📁 风格描点/ <span className="text-gray-400">(风格描点.txt)</span></div>
                      <div>├─ 📁 读者画像/ <span className="text-gray-400">(读者画像.txt)</span></div>
                      <div>├─ 📁 本书立意/ <span className="text-gray-400">(本书立意.txt)</span></div>
                      <div>└─ 📁 前文提要/ <span className="text-gray-400">(前文提要.txt, 前文提要作者声明.txt, 前文摘要.txt)</span></div>
                    </div>
                  </div>

                  {/* Folder 2: 大纲 */}
                  <div className="space-y-1 pt-1 border-t border-gray-200/60">
                    <div className="font-bold text-amber-700 flex items-center gap-1.5">
                      <Folder className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>📁 大纲/</span>
                      <span className="text-[10px] text-gray-400 font-sans font-normal">(阶梯大纲规划体系)</span>
                    </div>
                    <div className="pl-5 space-y-0.5 text-gray-600 text-[11px] font-sans">
                      <div>├─ 📁 总纲/ <span className="text-gray-400">(共 {(book.grandOutlines || []).length} 篇总纲 txt)</span></div>
                      <div>├─ 📁 大纲/ <span className="text-gray-400">(共 {(book.macroOutlines || []).length} 篇大纲 txt)</span></div>
                      <div>├─ 📁 卷纲/ <span className="text-gray-400">(共 {(book.volumes || []).length} 卷卷纲 txt)</span></div>
                      <div>├─ 📁 段纲/ <span className="text-gray-400">(共 {(book.volumeSegments || []).length} 段段纲 txt)</span></div>
                      <div>├─ 📁 章纲/ <span className="text-gray-400">(共 {(book.chapters || []).length} 章章节大纲 txt)</span></div>
                      <div>└─ 📁 后续/ <span className="text-gray-400">(共 {(book.futureOutlines || []).length} 条后续规划 txt, 大纲草稿.txt)</span></div>
                    </div>
                  </div>

                  {/* Folder 3: 正文 */}
                  <div className="space-y-1 pt-1 border-t border-gray-200/60">
                    <div className="font-bold text-emerald-700 flex items-center gap-1.5">
                      <Folder className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>📁 正文/</span>
                      <span className="text-[10px] text-gray-400 font-sans font-normal">(无细分子文件夹，章节标题命名)</span>
                    </div>
                    <div className="pl-5 space-y-0.5 text-gray-600 text-[11px] font-sans">
                      <div>└─ 📄 第1章 章节标题.txt ... 第{(book.chapters || []).length}章 章节标题.txt (共 {(book.chapters || []).length} 章)</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tips banner */}
              <div className="bg-amber-50/70 p-3 rounded-2xl border border-amber-200/60 text-left text-xs text-amber-900 leading-relaxed flex items-start gap-2">
                <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p>
                  同一个界面有多个文本框的内容，已分别归档至对应细分文件夹下，每一个文本框均以纯文本 (.txt) 文件存储，兼容任意文本编辑器、手机及云盘。
                </p>
              </div>

              {/* Progress indicator during zip generation */}
              {isGeneratingZip && (
                <div className="bg-purple-50 p-3.5 rounded-2xl border border-purple-200 flex items-center gap-3">
                  <Loader2 className="w-5 h-5 text-purple-600 animate-spin shrink-0" />
                  <div className="text-left">
                    <p className="text-xs font-bold text-purple-900">
                      {zipProgressStatus || '正在打包生成压缩包...'}
                    </p>
                    <p className="text-[11px] text-purple-600 font-medium">
                      请稍候，打包完成后浏览器将自动开始下载。
                    </p>
                  </div>
                </div>
              )}

              {/* Footer Buttons */}
              <div className="flex justify-end items-center gap-3 border-t pt-3 mt-1">
                <button
                  type="button"
                  onClick={() => setIsZipExportModalOpen(false)}
                  disabled={isGeneratingZip}
                  className="text-xs font-bold text-gray-500 bg-gray-50 px-4 py-2.5 rounded-xl border border-gray-150 hover:bg-gray-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleDownloadZip}
                  disabled={isGeneratingZip}
                  className="flex items-center gap-2 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 px-5 py-2.5 rounded-xl transition-all shadow-md cursor-pointer border-0 disabled:opacity-50 disabled:cursor-wait"
                >
                  {isGeneratingZip ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      打包下载中...
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      立即下载压缩包
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Bottom Tabs */}
      <footer className="h-16 border-t bg-white flex items-center justify-center px-4">
        <div className="flex bg-gray-105 p-1 rounded-2xl w-full max-w-md border border-gray-100">
          {[
            { id: 'constitution', label: '宪章', icon: Settings },
            { id: 'outline', label: '大纲', icon: Layout },
            { id: 'body', label: '正文', icon: FileText },
          ].map(tab => {
            const isBody = tab.id === 'body';
            return (
              <button
                key={tab.id}
                onClick={() => {
                  if (isBody) {
                    handleBodyTabClick();
                  } else {
                    setActiveTab(tab.id as any);
                  }
                }}
                onMouseDown={isBody ? startBodyTabLongPress : undefined}
                onMouseUp={isBody ? endBodyTabLongPress : undefined}
                onMouseLeave={isBody ? endBodyTabLongPress : undefined}
                onTouchStart={isBody ? startBodyTabLongPress : undefined}
                onTouchEnd={isBody ? endBodyTabLongPress : undefined}
                onTouchCancel={isBody ? endBodyTabLongPress : undefined}
                onContextMenu={isBody ? (e) => {
                  e.preventDefault();
                  setIsImportBodyModalOpen(true);
                } : undefined}
                className={cn(
                  "flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-bold transition-all relative select-none cursor-pointer",
                  activeTab === tab.id ? "bg-white text-indigo-600 shadow-sm" : "text-gray-500 hover:text-gray-700",
                  isBody && isBodyTabPressing && "scale-95 bg-indigo-100 text-indigo-700 ring-2 ring-indigo-300"
                )}
                title={isBody ? "正文（长按或右键可进入导入正文界面）" : tab.label}
              >
                <tab.icon className={cn("w-4 h-4", activeTab === tab.id ? "text-indigo-600 font-black" : "text-gray-400")} />
                <span>{tab.label}</span>
                {isBody && (
                  <span className="text-[9.5px] px-1.5 py-0.5 bg-indigo-50 border border-indigo-100/80 text-indigo-600 font-medium rounded-md hidden sm:inline-block leading-none">
                    长按导入
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Bookshelf />} />
        <Route path="/editor/:bookId" element={<Editor />} />
      </Routes>
    </Router>
  );
}
