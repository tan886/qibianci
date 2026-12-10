import { describe, it, expect } from 'vitest';
import {
  buildPrompt,
  estimateTokens,
  systemPrompt,
  quickQuestions,
  contextText,
  scenarioFromContext,
} from '../src/core/aiPrompt.js';

const context = {
  kind: 'word',
  bankName: '测试词库',
  part: 2,
  word: 'abandon',
  meaning: '放弃',
  phonetic: '/əˈbændən/',
  pos: 'v.',
};

describe('R11 提示词与上下文管理', () => {
  it('系统提示词包含当前模式与场景', () => {
    const text = systemPrompt('beginner', 'word');
    expect(text).toContain('初学者');
    expect(text).toContain('单词助手');
    expect(systemPrompt('english', 'sentence')).toContain('英语交流');
  });

  it('上下文会被写入 system 段，当前问题在最后', () => {
    const out = buildPrompt({ mode: 'beginner', scenario: 'word', context, userText: '怎么记？' });
    expect(out.prompt).toContain('<|im_start|>system');
    expect(out.prompt).toContain('abandon');
    expect(out.prompt.trim().endsWith('<|im_start|>assistant')).toBe(true);
    expect(out.prompt).toContain('怎么记？');
    expect(out.historyCount).toBe(0);
    expect(out.compressed).toBe(false);
  });

  it('预算不足时先丢最旧历史，当前问题保留', () => {
    const history = Array.from({ length: 10 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `历史消息 ${i} `.repeat(30),
    }));
    const out = buildPrompt({
      context,
      history,
      userText: '当前问题必须保留',
      contextSize: 1024,
      maxTokens: 256,
      maxPromptTokens: 500,
    });
    expect(out.prompt).toContain('当前问题必须保留');
    expect(out.historyCount).toBeLessThan(history.length);
    expect(out.compressed).toBe(true);
  });

  it('超长问题会被截断并标记 compressed', () => {
    const out = buildPrompt({
      context,
      userText: '很长的问题'.repeat(2000),
      contextSize: 1024,
      maxTokens: 256,
      maxPromptTokens: 500,
    });
    expect(out.truncatedUser).toBe(true);
    expect(out.compressed).toBe(true);
    expect(out.prompt).toContain('已截断');
  });

  it('历史按从旧到新拼接，只保留最近 10 条上限内的内容', () => {
    const history = [
      { role: 'user', content: '第一句' },
      { role: 'assistant', content: '第一答' },
      { role: 'user', content: '第二句' },
    ];
    const out = buildPrompt({ context, history, userText: '第三问', maxPromptTokens: 1500 });
    expect(out.historyCount).toBe(3);
    expect(out.prompt.indexOf('第一句')).toBeLessThan(out.prompt.indexOf('第二句'));
    expect(out.prompt.indexOf('第二句')).toBeLessThan(out.prompt.indexOf('第三问'));
  });

  it('R11.1：无关联单词/句子时不注入学习上下文', () => {
    const out = buildPrompt({ mode: 'beginner', scenario: 'general', context: null, userText: '解释一下第二次世界大战' });
    expect(out.prompt).not.toContain('[当前学习上下文]');
    expect(out.prompt).not.toContain('当前没有关联单词或句子');
    expect(out.prompt).toContain('解释一下第二次世界大战');
  });

  it('R11.1：系统提示词鼓励直接回答且只注入一次', () => {
    const text = systemPrompt('beginner', 'general');
    expect(text).toContain('不要无故拒绝正常的知识问题');
    expect(text).toContain('不要强行把话题拉回英语学习');
    const out = buildPrompt({
      context,
      history: [{ role: 'user', content: '上一个问题' }, { role: 'assistant', content: '上一个回答' }],
      userText: '普通问题',
    });
    const occurrences = out.prompt.split('<|im_start|>system').length - 1;
    expect(occurrences).toBe(1);
  });

  it('场景识别与快捷问题随上下文变化', () => {
    expect(scenarioFromContext({ kind: 'sentence' })).toBe('sentence');
    expect(scenarioFromContext({ word: 'apple' })).toBe('word');
    expect(scenarioFromContext(null)).toBe('general');
    expect(quickQuestions(context, 'word').length).toBeGreaterThan(0);
    expect(contextText(context)).toContain('abandon');
    expect(estimateTokens('中文abc')).toBeGreaterThan(0);
  });
});
