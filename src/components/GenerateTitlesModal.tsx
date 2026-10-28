import React, { useState, useEffect, useRef } from 'react';
import { 
  Sparkles, 
  X, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw, 
  Loader2, 
  ArrowRight,
  Filter,
  Check,
  FileText
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export interface ChapterItem {
  id: string;
  title: string;
  outline?: string;
  content?: string;
  order: number;
}

interface GenerateTitlesModalProps {
  isOpen: boolean;
  onClose: () => void;
  chapters: ChapterItem[];
  onSaveTitles: (updatedChapters: ChapterItem[]) => void;
  activeModelConfig: any;
}

/**
 * 判定未命名章节标准：
 * 1. 第x章 
 * 2. 第x章 未命名
 * 3. 第x章：未命名
 * 以及常见的全半角冒号、空格、纯序号等变体
 */
export function isChapterTitleUnnamed(rawTitle: string): boolean {
  if (!rawTitle || !rawTitle.trim()) return true;
  const t = rawTitle.trim();

  if (t === '未命名') return true;

  // 匹配 第x章 / 第x章  / 第x章 未命名 / 第x章：未命名 / 第x章:未命名
  const chapterUnnamedRegex = /^第\s*[0-9一二三四五六七八九十百千万a-zA-Z]+\s*章\s*([：:]\s*)?(未命名)?\s*$/;
  if (chapterUnnamedRegex.test(t)) return true;

  // 检查提取前缀后是否无实质标题或为“未命名”
  const prefixMatch = t.match(/^第\s*[0-9一二三四五六七八九十百千万a-zA-Z]+\s*章[\s：:]*/);
  if (prefixMatch) {
    const remainder = t.slice(prefixMatch[0].length).trim();
    if (remainder === '' || remainder === '未命名') {
      return true;
    }
  }

  // Chapter 1 / Chapter 1: Untitled
  const enRegex = /^Chapter\s*\d+\s*([：:]\s*)?(Untitled)?\s*$/i;
  if (enRegex.test(t)) return true;

  return false;
}

/**
 * 将生成后的标题统一格式化为：
 * 第x章 标题
 * 去除冒号，保留第x章并紧跟空格和纯标题
 */
export function formatStandardChapterTitle(originalTitle: string, order: number, newTitleContent: string): string {
  const cleanTitle = newTitleContent
    .trim()
    .replace(/^[：:\s]+|[：:\s]+$/g, '')
    .slice(0, 8); // 严格限制不超过8个字

  const prefixMatch = originalTitle.match(/^第\s*[0-9一二三四五六七八九十百千万a-zA-Z]+\s*章/);
  const prefix = prefixMatch ? prefixMatch[0].replace(/\s+/g, '') : `第${order}章`;
  
  return `${prefix} ${cleanTitle}`;
}

export const GenerateTitlesModal: React.FC<GenerateTitlesModalProps> = ({
  isOpen,
  onClose,
  chapters,
  onSaveTitles,
  activeModelConfig
}) => {
  // 每个章节暂存的生成标题内容（纯标题部分，不含前缀）
  const [generatedTitleMap, setGeneratedTitleMap] = useState<Record<string, string>>({});
  // 生成状态：'idle' | 'loading' | 'success' | 'error'
  const [statusMap, setStatusMap] = useState<Record<string, 'idle' | 'loading' | 'success' | 'error'>>({});
  // 错误信息
  const [errorMap, setErrorMap] = useState<Record<string, string>>({});
  // 筛选类型：'all' | 'unnamed' | 'named'
  const [filterTab, setFilterTab] = useState<'all' | 'unnamed' | 'named'>('all');
  // 批量生成中状态
  const [isBatchGenerating, setIsBatchGenerating] = useState(false);
  // 当前正在处理的章节进度
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number; title: string } | null>(null);
  // 终止标记
  const abortBatchRef = useRef(false);
  // 当前高亮/正在处理的滚动节点引用
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // 模态框打开时初始化状态
  useEffect(() => {
    if (isOpen) {
      setGeneratedTitleMap({});
      setStatusMap({});
      setErrorMap({});
      setIsBatchGenerating(false);
      setBatchProgress(null);
      abortBatchRef.current = false;
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // 统计信息
  const totalCount = chapters.length;
  const unnamedChapters = chapters.filter(c => isChapterTitleUnnamed(c.title));
  const namedChapters = chapters.filter(c => !isChapterTitleUnnamed(c.title));
  const unnamedCount = unnamedChapters.length;
  const namedCount = namedChapters.length;

  // 根据当前筛选展示章节列表
  const displayedChapters = chapters.filter(ch => {
    const isUnnamed = isChapterTitleUnnamed(ch.title);
    if (filterTab === 'unnamed') return isUnnamed;
    if (filterTab === 'named') return !isUnnamed;
    return true;
  });

  // 单章生成标题
  const handleGenerateSingleTitle = async (ch: ChapterItem) => {
    if (statusMap[ch.id] === 'loading') return;

    setStatusMap(prev => ({ ...prev, [ch.id]: 'loading' }));
    setErrorMap(prev => ({ ...prev, [ch.id]: '' }));

    try {
      const response = await fetch('/api/ai/generate-chapter-title', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chapterTitle: ch.title,
          content: ch.content || '',
          outline: ch.outline || '',
          chapterOrder: ch.order,
          modelConfig: activeModelConfig
        })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `请求失败 (${response.status})`);
      }

      const data = await response.json();
      const newTitle = (data.title || '').trim().slice(0, 8); // 确保不超过8个字

      setGeneratedTitleMap(prev => ({ ...prev, [ch.id]: newTitle }));
      setStatusMap(prev => ({ ...prev, [ch.id]: 'success' }));
    } catch (err: any) {
      console.error('生成章节标题失败:', err);
      setErrorMap(prev => ({ ...prev, [ch.id]: err.message || '生成失败' }));
      setStatusMap(prev => ({ ...prev, [ch.id]: 'error' }));
    }
  };

  // 批量一键生成所有未命名章节的标题
  const handleBatchGenerateUnnamed = async () => {
    if (isBatchGenerating) return;

    const targets = chapters.filter(c => isChapterTitleUnnamed(c.title));
    if (targets.length === 0) {
      alert("当前没有检测到未命名的章节！");
      return;
    }

    setIsBatchGenerating(true);
    abortBatchRef.current = false;

    for (let i = 0; i < targets.length; i++) {
      if (abortBatchRef.current) {
        break;
      }

      const targetCh = targets[i];
      setBatchProgress({
        current: i + 1,
        total: targets.length,
        title: targetCh.title
      });

      // 滚动到当前处理章节
      if (rowRefs.current[targetCh.id]) {
        rowRefs.current[targetCh.id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }

      setStatusMap(prev => ({ ...prev, [targetCh.id]: 'loading' }));

      try {
        const response = await fetch('/api/ai/generate-chapter-title', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chapterTitle: targetCh.title,
            content: targetCh.content || '',
            outline: targetCh.outline || '',
            chapterOrder: targetCh.order,
            modelConfig: activeModelConfig
          })
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error || `失败 (${response.status})`);
        }

        const data = await response.json();
        const newTitle = (data.title || '').trim().slice(0, 8);

        setGeneratedTitleMap(prev => ({ ...prev, [targetCh.id]: newTitle }));
        setStatusMap(prev => ({ ...prev, [targetCh.id]: 'success' }));
      } catch (err: any) {
        setErrorMap(prev => ({ ...prev, [targetCh.id]: err.message || '生成出错' }));
        setStatusMap(prev => ({ ...prev, [targetCh.id]: 'error' }));
      }
    }

    setIsBatchGenerating(false);
    setBatchProgress(null);
  };

  // 停止批量生成
  const handleStopBatch = () => {
    abortBatchRef.current = true;
    setIsBatchGenerating(false);
    setBatchProgress(null);
  };

  // 应用已生成的标题
  const handleApplyTitles = () => {
    const updatedChapters = chapters.map(ch => {
      const generatedName = generatedTitleMap[ch.id];
      if (generatedName && generatedName.trim()) {
        const formattedTitle = formatStandardChapterTitle(ch.title, ch.order, generatedName);
        return {
          ...ch,
          title: formattedTitle
        };
      }
      return ch;
    });

    const modifiedCount = Object.keys(generatedTitleMap).filter(id => String(generatedTitleMap[id] || '').trim().length > 0).length;
    onSaveTitles(updatedChapters);
    onClose();
  };

  const hasAnyGenerated = Object.values(generatedTitleMap).some(t => String(t || '').trim().length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm overflow-hidden animate-in fade-in duration-200">
      <motion.div 
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        className="bg-white w-full max-w-4xl max-h-[90vh] rounded-2xl shadow-2xl border border-gray-150 flex flex-col overflow-hidden text-gray-800"
      >
        {/* 顶部 Header */}
        <div className="px-6 py-4 border-b border-gray-150 flex items-center justify-between bg-gradient-to-r from-indigo-50/70 via-white to-indigo-50/40 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-gray-800 text-base">智能生成章节标题</h3>
                <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full border border-indigo-200/60">
                  AI正文提炼
                </span>
              </div>
              <p className="text-xs text-gray-500 font-medium mt-0.5">
                自动识别未命名章节（第x章 / 第x章 未命名 / 第x章：未命名），由模型阅读对应正文提炼不超过8字的规范章节标题
              </p>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose}
            disabled={isBatchGenerating}
            className="p-1.5 hover:bg-gray-150 rounded-xl transition-colors text-gray-400 hover:text-gray-700 cursor-pointer disabled:opacity-40"
            title="关闭窗口"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 概览统计与快捷过滤条 */}
        <div className="px-6 py-3 bg-gray-50/80 border-b border-gray-150 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer border ${
                filterTab === 'all' 
                  ? 'bg-white text-indigo-700 border-indigo-200 shadow-sm' 
                  : 'bg-transparent text-gray-600 border-transparent hover:bg-gray-100'
              }`}
            >
              全部章纲 ({totalCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('unnamed')}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer border flex items-center gap-1.5 ${
                filterTab === 'unnamed' 
                  ? 'bg-amber-50 text-amber-800 border-amber-300 shadow-sm' 
                  : 'bg-transparent text-amber-700 border-transparent hover:bg-amber-50/60'
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
              未命名章节 ({unnamedCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('named')}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer border flex items-center gap-1.5 ${
                filterTab === 'named' 
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 shadow-sm' 
                  : 'bg-transparent text-emerald-700 border-transparent hover:bg-emerald-50/60'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              已有标题 ({namedCount})
            </button>
          </div>

          <div className="flex items-center gap-2">
            {isBatchGenerating ? (
              <button
                type="button"
                onClick={handleStopBatch}
                className="h-8 px-4 bg-rose-50 text-rose-700 hover:bg-rose-100 font-extrabold text-xs rounded-xl transition-colors shadow-sm cursor-pointer border border-rose-200 flex items-center gap-1.5"
              >
                <X className="w-3.5 h-3.5" />
                终止生成
              </button>
            ) : (
              <button
                type="button"
                onClick={handleBatchGenerateUnnamed}
                disabled={unnamedCount === 0}
                className="h-8 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold text-xs rounded-xl transition-all shadow-sm cursor-pointer flex items-center gap-1.5 active:scale-95"
                title="按顺序自动阅读各未命名章节正文并生成标题"
              >
                <Sparkles className="w-3.5 h-3.5" />
                一键生成所有未命名标题 ({unnamedCount} 章)
              </button>
            )}
          </div>
        </div>

        {/* 批量处理进度条 */}
        {isBatchGenerating && batchProgress && (
          <div className="px-6 py-2.5 bg-indigo-50 border-b border-indigo-150 flex items-center justify-between text-xs text-indigo-900 font-bold shrink-0 animate-pulse">
            <div className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span>正在阅读正文生成标题：【{batchProgress.title}】({batchProgress.current} / {batchProgress.total} 章)...</span>
            </div>
            <span className="font-mono text-indigo-700 font-extrabold">
              {Math.round((batchProgress.current / batchProgress.total) * 100)}%
            </span>
          </div>
        )}

        {/* 规则说明横条 */}
        <div className="px-6 py-2 bg-amber-50/60 border-b border-amber-150 text-[11px] text-amber-900 flex items-center justify-between shrink-0">
          <span className="font-medium">
            💡 未命名识别标准：包含 <strong>第x章 </strong>、<strong>第x章 未命名</strong>、<strong>第x章：未命名</strong> 等格式。生成后将统一转为 <strong>第x章 标题</strong>（标题限制8字以内）。
          </span>
          <span className="text-amber-800 font-bold shrink-0 ml-2">标题要求 ≤ 8字</span>
        </div>

        {/* 可滑动章节列表 */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 divide-y divide-gray-100">
          {displayedChapters.length === 0 ? (
            <div className="text-center py-12 text-gray-400 text-sm font-medium">
              {filterTab === 'unnamed' ? '太棒了！当前没有任何未命名的章节！' : '暂无对应章节'}
            </div>
          ) : (
            displayedChapters.map((ch) => {
              const isUnnamed = isChapterTitleUnnamed(ch.title);
              const status = statusMap[ch.id] || 'idle';
              const errorMsg = errorMap[ch.id];
              const generatedVal = generatedTitleMap[ch.id] ?? '';
              const finalFormattedPreview = generatedVal.trim() 
                ? formatStandardChapterTitle(ch.title, ch.order, generatedVal)
                : null;
              const bodyLength = (ch.content || '').trim().length;

              return (
                <div 
                  key={ch.id} 
                  ref={el => rowRefs.current[ch.id] = el}
                  className={`pt-3 first:pt-0 transition-colors rounded-xl p-3 ${
                    status === 'loading' 
                      ? 'bg-indigo-50/70 border border-indigo-200' 
                      : isUnnamed 
                        ? 'bg-amber-50/30 hover:bg-amber-50/60 border border-amber-150/60' 
                        : 'bg-white hover:bg-gray-50/80 border border-gray-150'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    {/* 左侧：原章节标题与状态 */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-gray-100 text-gray-700">
                          #{ch.order}
                        </span>
                        <span className="font-bold text-gray-800 text-sm truncate" title={ch.title}>
                          {ch.title}
                        </span>

                        {isUnnamed ? (
                          <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-200">
                            未命名章节
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            已命名
                          </span>
                        )}

                        {bodyLength > 0 ? (
                          <span className="text-[10px] font-medium text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-100">
                            正文 {bodyLength.toLocaleString()} 字
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                            暂无正文
                          </span>
                        )}
                      </div>

                      {/* 章纲摘要或正文前导预览 */}
                      {ch.outline && (
                        <p className="text-[11px] text-gray-400 truncate mt-1">
                          章纲：{ch.outline.replace(/[\r\n]+/g, ' ').slice(0, 60)}...
                        </p>
                      )}
                    </div>

                    {/* 右侧：生成与预览操作 */}
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleGenerateSingleTitle(ch)}
                        disabled={status === 'loading' || isBatchGenerating}
                        className="h-8 px-3 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-40 font-bold text-xs rounded-xl transition-colors cursor-pointer border border-indigo-200/80 flex items-center gap-1.5"
                        title={bodyLength === 0 ? "正文为空，将参考章纲提炼" : "由模型阅读本章正文提炼标题"}
                      >
                        {status === 'loading' ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            生成中...
                          </>
                        ) : generatedVal ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5" />
                            重新生成
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            生成标题
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* 标题生成结果与编辑输入框 */}
                  <div className="mt-2.5 pt-2.5 border-t border-gray-150/70 flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-gray-500 shrink-0 font-medium">
                      <span>生成标题：</span>
                    </div>

                    <div className="flex-1 flex items-center gap-2">
                      <input 
                        type="text"
                        maxLength={8}
                        placeholder={status === 'loading' ? '正在阅读正文提炼中...' : '点击右侧按钮生成，或直接手动输入（≤8字）'}
                        value={generatedVal}
                        onChange={(e) => {
                          const val = e.target.value.slice(0, 8);
                          setGeneratedTitleMap(prev => ({ ...prev, [ch.id]: val }));
                        }}
                        className="flex-1 bg-white border border-gray-250 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-lg px-2.5 py-1 text-xs text-gray-800 outline-none transition-all placeholder:text-gray-300"
                      />
                      <span className="text-[10px] font-mono text-gray-400 shrink-0">
                        {generatedVal.length}/8字
                      </span>
                    </div>

                    {/* 最终保存格式预览 */}
                    {finalFormattedPreview && (
                      <div className="flex items-center gap-1.5 text-xs bg-indigo-50/80 text-indigo-900 font-bold px-2.5 py-1 rounded-lg border border-indigo-200 shrink-0">
                        <ArrowRight className="w-3 h-3 text-indigo-500" />
                        <span>将写入：</span>
                        <span className="text-indigo-700 underline underline-offset-2">{finalFormattedPreview}</span>
                      </div>
                    )}
                  </div>

                  {errorMsg && (
                    <div className="mt-1.5 text-[11px] text-rose-600 font-medium flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {errorMsg}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* 底部 Footer 确认操作条 */}
        <div className="px-6 py-4 border-t border-gray-150 bg-gray-50/90 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-gray-500 font-medium text-left">
            已就绪新标题：<strong className="text-indigo-600">{Object.values(generatedTitleMap).filter(v => String(v || '').trim().length > 0).length}</strong> / {totalCount} 章
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-gray-600 bg-white hover:bg-gray-100 border border-gray-250 rounded-xl transition-colors cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleApplyTitles}
              disabled={!hasAnyGenerated}
              className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-xl transition-all shadow-sm cursor-pointer flex items-center gap-1.5 active:scale-95"
            >
              <Check className="w-4 h-4" />
              应用并保存到全书
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
