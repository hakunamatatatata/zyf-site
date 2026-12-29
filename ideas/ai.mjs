import { $, copy, escape } from './ui.mjs';
import { roles, kinds } from './engine.mjs';
import { promptFor } from './references.mjs';

const endpoint = 'https://zyf-ideas-ai.1157521513.workers.dev/refine';

async function refine(input, signal) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    body: JSON.stringify(input),
    signal
  });
  if (response.status === 429) throw new Error('当前免费额度已达上限，请稍后再试。');
  if (!response.ok) throw new Error('在线模型暂时无法生成，请稍后重试。');
  const { text } = await response.json();
  if (typeof text !== 'string' || !text.trim()) throw new Error('模型没有返回有效方案，请重试。');
  return text.trim();
}

export function openAI(round, idea, modal, track) {
  const input = {
    kind: kinds[round.kind],
    clues: round.items.map(({ word }, i) => ({ role: roles[round.cols[i]], word })),
    draft: [idea.title, idea.body, idea.tip].join('\n')
  };
  let activeRequest;
  modal('AI 深化', '<section id="aiForm">' +
    '<h3>' + escape(idea.title) + '</h3>' +
    '<p>' + escape(input.clues.map(({ word }) => word).join(' × ')) + '</p>' +
    '<p class="small">在线生成使用当前词组和这条创意参考。</p>' +
    '<p id="aiStatus" role="status" class="small"></p><div class="output" id="answer"></div>' +
    '<div class="row end"><button type="button" class="secondary" id="prompt">复制提示词</button>' +
    '<button type="button" class="secondary" id="retryAI" hidden>重试</button>' +
    '<button type="button" class="secondary" id="cancelAI" hidden>取消</button>' +
    '<button type="button" class="primary" id="copyAnswer" hidden>复制方案</button>' +
    '</div></section>', () => activeRequest?.abort());

  const status = $('aiStatus');
  const output = $('answer');
  const retry = $('retryAI');
  const cancel = $('cancelAI');
  const copyAnswer = $('copyAnswer');
  $('prompt').onclick = () => copy(promptFor(round, idea));
  copyAnswer.onclick = () => copy(output.textContent);
  cancel.onclick = () => activeRequest?.abort();
  retry.onclick = generate;
  generate();

  async function generate() {
    track('idea_ai_start');
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(35000);
    activeRequest = controller;
    status.textContent = '正在生成详细方案…';
    output.textContent = '';
    retry.hidden = true;
    cancel.hidden = false;
    copyAnswer.hidden = true;
    try {
      output.textContent = await refine(input, AbortSignal.any([controller.signal, timeout]));
      status.textContent = '生成完成';
      copyAnswer.hidden = false;
      track('idea_ai_success');
    } catch (error) {
      track(controller.signal.aborted ? 'idea_ai_cancel' : 'idea_ai_failure');
      if (controller.signal.aborted) status.textContent = '已取消生成。';
      else if (timeout.aborted) status.textContent = '生成超时，请稍后重试。';
      else if (error instanceof TypeError) status.textContent = '暂时连不上在线模型，请稍后重试。';
      else status.textContent = error.message;
      retry.hidden = false;
    } finally {
      cancel.hidden = true;
      if (activeRequest === controller) activeRequest = null;
    }
  }
}
