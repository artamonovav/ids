// Эталонный шаблон локализации: пустой frontmatter и тело Markdown.
// Порядок полей и комментарии воспроизводит lib/frontmatter.ts.

import type { Frontmatter } from "./types"

export const EMPTY_FRONTMATTER: Frontmatter = {
  number: "SPAS-0001",
  client: "Холдинг Т1",
  type: "Дефект",
  environment: "Препрод",
  symptom: "",
  product: [],
  version: "",
  flaky: "Нет",
  scope: "Единичное",
  root_cause: "",
  resolution: "",
  related: [],
  author: "",
}

export const TEMPLATE_BODY = `## Шаги воспроизведения

1. Шаг 1
2. Шаг 2
3. Шаг 3

## Документация

Описание работы системы по документации. Пункт должен отвечать на вопрос, избыточное ли это требование или дефект анализа/разработки. Обязательно прикладывать выдержку из документа, которая чётко отражает процесс. Ключевые места выделить **жирным шрифтом**. При отсутствии описания также фиксировать это с названиями документов, в которых осуществлялся поиск (при отсутствии описаний требуется заводить отдельный дефект документации на команды развития).

## Локализация

Описание проделанных шагов для локализации проблемы: ход размышлений, ошибки в консоли и логах, скриншоты.

![вложениеОписание](attachments/image.png)

\`\`\`код
some code or log
\`\`\`

Описание места проблемы и её причины.

## Варианты исправлений

Возможные рекомендации по исправлению. При отсутствии вариантов передать дефект на анализ разработчикам команды поддержки.
`

// --- Раздел «Шаги воспроизведения» -----------------------------------------

const REPRO_HEADING = "Шаги воспроизведения"

/** Разделы тела — пары «заголовок → содержимое до следующего ## ». */
function splitSections(body: string): { title: string; lines: string[] }[] {
  const lines = body.replace(/\r\n/g, "\n").split("\n")
  const sections: { title: string; lines: string[] }[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = /^##\s+(.+?)\s*$/.exec(lines[i])
    if (!m) continue
    const start = i + 1
    let end = lines.length
    for (let j = start; j < lines.length; j++) {
      if (/^##\s/.test(lines[j])) {
        end = j
        break
      }
    }
    sections.push({ title: m[1], lines: lines.slice(start, end) })
  }
  return sections
}

/** Содержимое раздела «Шаги воспроизведения» из тела (null — нет или пусто). */
export function extractReproSteps(body: string): string | null {
  const section = splitSections(body).find((s) => s.title === REPRO_HEADING)
  const text = section ? section.lines.join("\n").trim() : ""
  return text || null
}

/** Тело уточнения: шаблон, в котором раздел «Шаги воспроизведения» заполнен
 *  из уточняемой локализации. Если в родителе раздела нет (или он пуст) —
 *  шаблон остаётся как есть (раздел с placeholder-шагами). */
export function clarificationBody(parentBody: string, templateBody: string): string {
  const steps = extractReproSteps(parentBody)
  if (!steps) return templateBody
  const lines = templateBody.replace(/\r\n/g, "\n").split("\n")
  const idx = lines.findIndex((l) => /^##\s+Шаги воспроизведения\s*$/.test(l))
  if (idx === -1) return templateBody
  let end = lines.length
  for (let j = idx + 1; j < lines.length; j++) {
    if (/^##\s/.test(lines[j])) {
      end = j
      break
    }
  }
  return [
    ...lines.slice(0, idx),
    `## ${REPRO_HEADING}`,
    "",
    steps,
    "",
    ...lines.slice(end),
  ].join("\n")
}
