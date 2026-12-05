// Тесты шаблона уточнения: копирование раздела «Шаги воспроизведения».
import { describe, expect, it } from "vitest"
import { TEMPLATE_BODY, clarificationBody, extractReproSteps } from "./template"

const parentBody = `## Шаги воспроизведения

1. Открыть форму
2. Нажать Сохранить
3. Наблюдать зависание

## Документация

Описание по документации.
`

describe("extractReproSteps", () => {
  it("извлекает шаги из раздела родителя", () => {
    expect(extractReproSteps(parentBody)).toBe(
      "1. Открыть форму\n2. Нажать Сохранить\n3. Наблюдать зависание"
    )
  })

  it("null, если раздела нет", () => {
    expect(extractReproSteps("## Документация\n\nТекст\n")).toBeNull()
  })

  it("null, если раздел пуст", () => {
    expect(extractReproSteps("## Шаги воспроизведения\n\n## Документация\n")).toBeNull()
  })

  it("берёт раздел до конца документа (последний раздел)", () => {
    expect(extractReproSteps("## Шаги воспроизведения\n\n1. Шаг")).toBe("1. Шаг")
  })
})

describe("clarificationBody", () => {
  it("шаблон с шагами родителя вместо placeholder-шагов", () => {
    const body = clarificationBody(parentBody, TEMPLATE_BODY)
    expect(body).toContain("1. Открыть форму")
    expect(body).toContain("2. Нажать Сохранить")
    expect(body).not.toContain("1. Шаг 1")
    // остальные разделы — из шаблона
    expect(body).toContain("## Документация")
    expect(body).toContain("## Локализация")
    expect(body).toContain("## Варианты исправлений")
  })

  it("порядок разделов сохраняется: шаги — первый раздел", () => {
    const body = clarificationBody(parentBody, TEMPLATE_BODY)
    expect(body.indexOf("## Шаги воспроизведения")).toBeLessThan(body.indexOf("## Документация"))
    expect(body.indexOf("## Документация")).toBeLessThan(body.indexOf("## Локализация"))
    expect(body.indexOf("## Локализация")).toBeLessThan(body.indexOf("## Варианты исправлений"))
  })

  it("без шагов у родителя — шаблон как есть", () => {
    expect(clarificationBody("## Документация\n\nТекст\n", TEMPLATE_BODY)).toBe(TEMPLATE_BODY)
  })

  it("CRLF в родителе нормализуется", () => {
    const crlf = parentBody.replace(/\n/g, "\r\n")
    expect(clarificationBody(crlf, TEMPLATE_BODY)).toContain("1. Открыть форму")
  })
})
