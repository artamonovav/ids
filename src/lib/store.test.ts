// Тесты store: уточнение (clarify) и открытие файлов (openFile).
import { describe, expect, it, beforeEach } from "vitest"
import { useStore } from "./store"
import { seedStore } from "../test/store-seed"

beforeEach(() => {
  seedStore(3)
})

describe("clarify", () => {
  it("создаёт localization-2.md с parentId и скопированным frontmatter", async () => {
    const parent = useStore.getState().files[0]
    const id = await useStore.getState().clarify(parent.id)
    const clar = useStore.getState().files.find((f) => f.id === id)
    expect(clar).toBeTruthy()
    expect(clar?.fileName).toBe("localization-2.md")
    expect(clar?.number).toBe(parent.number)
    expect(clar?.parentId).toBe(parent.id)
    expect(clar?.frontmatter.client).toBe(parent.frontmatter.client)
    expect(clar?.frontmatter.type).toBe(parent.frontmatter.type)
    expect(clar?.frontmatter.symptom).toBe(parent.frontmatter.symptom)
    expect(clar?.dirty).toBe(true)
  })

  it("копирует шаги воспроизведения из уточняемой локализации", async () => {
    const parent = useStore.getState().files[0]
    useStore.setState((s) => ({
      files: s.files.map((f) =>
        f.id === parent.id
          ? {
              ...f,
              body:
                "## Шаги воспроизведения\n\n1. Открыть\n2. Кликнуть\n\n## Документация\n\nТекст.",
            }
          : f
      ),
    }))
    const id = await useStore.getState().clarify(parent.id)
    const clar = useStore.getState().files.find((f) => f.id === id)
    expect(clar?.body).toContain("1. Открыть")
    expect(clar?.body).toContain("2. Кликнуть")
    expect(clar?.body).not.toContain("1. Шаг 1")
    expect(clar?.body).toContain("## Документация")
  })

  it("без шагов у родителя — тело из шаблона", async () => {
    const parent = useStore.getState().files[0]
    const id = await useStore.getState().clarify(parent.id)
    const clar = useStore.getState().files.find((f) => f.id === id)
    expect(clar?.body).toContain("1. Шаг 1")
  })

  it("нумерация продолжается: localization-3.md после существующей -2", async () => {
    const parent = useStore.getState().files[0]
    useStore.setState((s) => ({
      files: [
        ...s.files,
        { ...parent, id: `${parent.number}/localization-2.md`, fileName: "localization-2.md" },
      ],
    }))
    const id = await useStore.getState().clarify(parent.id)
    const clar = useStore.getState().files.find((f) => f.id === id)
    expect(clar?.fileName).toBe("localization-3.md")
  })

  it("редактор открывается на уточнении в режиме edit", async () => {
    const parent = useStore.getState().files[0]
    const id = await useStore.getState().clarify(parent.id)
    expect(useStore.getState().editing).toEqual({
      number: parent.number,
      fileId: id,
      mode: "edit",
    })
  })
})

describe("openFile", () => {
  it("несинхронизированный файл (dirty) открывается в режиме edit", async () => {
    const dirty = useStore.getState().files.find((f) => f.dirty)
    expect(dirty).toBeTruthy()
    await useStore.getState().openFile(dirty!.id)
    expect(useStore.getState().editing.mode).toBe("edit")
    expect(useStore.getState().editing.fileId).toBe(dirty!.id)
  })

  it("синхронизированный файл открывается в режиме view", async () => {
    const clean = useStore.getState().files.find((f) => !f.dirty)
    await useStore.getState().openFile(clean!.id)
    expect(useStore.getState().editing.mode).toBe("view")
  })

  it("возврат к несинхронизированному уточнению — снова edit, не «только чтение»", async () => {
    const parent = useStore.getState().files.find((f) => !f.dirty)!
    expect(parent.fileName).toBe("localization.md")
    const id = await useStore.getState().clarify(parent.id)
    expect(id).toBeTruthy()
    // пользователь переключился на родителя и вернулся
    await useStore.getState().openFile(parent.id)
    expect(useStore.getState().editing.mode).toBe("view")
    await useStore.getState().openFile(id as string)
    expect(useStore.getState().editing.mode).toBe("edit")
  })
})
