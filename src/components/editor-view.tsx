import * as React from "react"
import { useStore, isEditable, isTmpFile } from "@/lib/store"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  ArrowLeft,
  Save,
  Pencil,
  PencilLine,
  Copy,
  FileText,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  RefreshCw,
  Trash2,
} from "lucide-react"
import { FrontmatterForm } from "@/components/frontmatter-form"
import { MarkdownEditor } from "@/components/markdown-editor"
import {
  serializeDocument,
  formatAuthor,
} from "@/lib/frontmatter"
import { readDictionaries } from "@/lib/repo"
import type { Attachment, Frontmatter, Localization } from "@/lib/types"

function fmtTime(ts: number): string {
  return new Date(ts).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Moscow",
  })
}

export function EditorView() {
  const editing = useStore((s) => s.editing)
  const files = useStore((s) => s.files)
  const patchFile = useStore((s) => s.patchFile)
  const upsertFile = useStore((s) => s.upsertFile)
  const clarify = useStore((s) => s.clarify)
  const setEditMode = useStore((s) => s.setEditMode)
  const closeEditor = useStore((s) => s.closeEditor)
  const openFile = useStore((s) => s.openFile)
  const sync = useStore((s) => s.sync)
  const syncing = useStore((s) => s.syncing)
  const removeFile = useStore((s) => s.removeFile)
  const repoFiles = useStore((s) => s.repoFiles)
  const writeDictionary = useStore((s) => s.writeDictionary)
  const dictionaries = React.useMemo(
    () => readDictionaries(repoFiles),
    [repoFiles]
  )
  const config = useStore((s) => s.config)
  const { toast } = useToast()

  const activeFile: Localization | undefined = React.useMemo(
    () => files.find((f) => f.id === editing.fileId),
    [files, editing.fileId]
  )

  const editable = !!activeFile && isEditable(activeFile, editing.mode)
  const numberLocked = !!activeFile && !isTmpFile(activeFile)
  // Удаление: несинхронизированный черновик (.tmp не попадает в git)
  // и уточнение (передумали / создано случайно — удаляется вместе с файлом
  // на диске, попадёт в синхронизацию как удаление).
  const canDelete =
    !!activeFile && (isTmpFile(activeFile) || !!activeFile.parentId)

  const folderFiles = React.useMemo(
    () => (editing.number ? files.filter((f) => f.number === editing.number) : []),
    [files, editing.number]
  )

  const existingNumbers = React.useMemo(() => {
    const set = new Set<string>()
    const currentNumber = activeFile?.number ?? ""
    for (const f of files) {
      // дубликат = ДРУГАЯ папка с тем же номером.
      // свой номер + siblings/parent в той же папке — не дубликат
      // (уточнение localization-N.md легально делит номер-папку с родителем).
      if (
        f.id !== editing.fileId &&
        f.number &&
        f.number !== currentNumber &&
        !f.fileName.startsWith(".tmp/")
      ) {
        set.add(f.number)
      }
    }
    return [...set]
  }, [files, editing.fileId, activeFile?.number])

  const profileAuthor = formatAuthor(config.profile.name, config.profile.email)

  const [fm, setFm] = React.useState<Frontmatter>(activeFile?.frontmatter ?? ({} as Frontmatter))
  const [body, setBody] = React.useState<string>(activeFile?.body ?? "")
  const [attachments, setAttachments] = React.useState<Attachment[]>(activeFile?.attachments ?? [])
  const [showSource, setShowSource] = React.useState(false)
  const [fmOpen, setFmOpen] = React.useState(() => activeFile?.dirty ?? false)
  const [alertOpen, setAlertOpen] = React.useState(false)
  const [missing, setMissing] = React.useState<string[]>([])
  const [deleteOpen, setDeleteOpen] = React.useState(false)

  /** Кэш несохранённых правок по файлам (живёт, пока открыт редактор):
   *  переключение между вкладками файлов (localization ↔ localization-2)
   *  не должно терять введённые данные. Очищается при сохранении,
   *  отмене правок и удалении. */
  const editsCache = React.useRef(
    new Map<string, { fm: Frontmatter; body: string; attachments: Attachment[] }>()
  )
  const lastFileIdRef = React.useRef<string | null>(null)
  const currentRef = React.useRef({ fm, body, attachments })
  currentRef.current = { fm, body, attachments }

  /** Есть ли локальные правки, которых ещё нет в store (иначе кэшировать
   *  нечего — при возврате состояние перечитается из store, в т.ч.
   *  свежее после синхронизации). */
  function hasUnsavedEdits(id: string, cur: { fm: Frontmatter; body: string; attachments: Attachment[] }): boolean {
    const f = useStore.getState().files.find((x) => x.id === id)
    if (!f) return false
    return (
      JSON.stringify(cur.fm) !== JSON.stringify(f.frontmatter) ||
      cur.body !== f.body ||
      JSON.stringify(cur.attachments) !== JSON.stringify(f.attachments)
    )
  }

  // (Ре)загрузка локального состояния при смене файла.
  React.useEffect(() => {
    // Правки предыдущего файла — в кэш, до подмены локального состояния.
    const prevId = lastFileIdRef.current
    if (prevId && prevId !== editing.fileId && hasUnsavedEdits(prevId, currentRef.current)) {
      editsCache.current.set(prevId, currentRef.current)
    }
    lastFileIdRef.current = editing.fileId
    const file = useStore.getState().files.find((f) => f.id === editing.fileId)
    if (!file) return
    const cached = editsCache.current.get(file.id)
    if (cached) {
      // Возврат к файлу с несохранёнными правками — восстанавливаем их.
      setFm(cached.fm)
      setBody(cached.body)
      setAttachments(cached.attachments)
      return
    }
    setFm(file.frontmatter)
    setBody(file.body)
    setAttachments(file.attachments)
    // Просмотр сохранённой локализации (dirty=false) → frontmatter свёрнут;
    // редактирование черновика (dirty=true) → развёрнут для заполнения полей.
    setFmOpen(file.dirty ?? false)
  }, [editing.fileId])

  // Автосохранение недооформленных черновиков (.tmp) и уточнений
  // (parentId: файл уже на диске, правки персистятся и переживают
  // перезагрузку; для остальных KB-файлов — только явное Сохранить).
  const saveTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  React.useEffect(() => {
    if (!activeFile) return
    const isTmp = activeFile.fileName.startsWith(".tmp/") || !activeFile.number
    const isClarification = !!activeFile.parentId
    if (!isTmp && !isClarification) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      const current = useStore.getState().files.find((f) => f.id === activeFile.id)
      if (!current) return
      // если .tmp-черновик уже перенесён в базу знаний — автосохранение не трогает
      if (isTmp && !current.fileName.startsWith(".tmp/") && current.number) return
      if (isTmp) {
        const spaceCode = useStore.getState().config.profile.spaceCode || "SPAS"
        const defaultPrefix = `${spaceCode}-`
        const num = fm.number.trim()
        const fileName = num && num !== defaultPrefix ? `.tmp/${num}.md` : current.fileName
        patchFile(current.id, { frontmatter: fm, body, attachments, fileName })
      } else {
        // уточнение: имя файла не меняется (localization-N.md)
        patchFile(current.id, { frontmatter: fm, body, attachments })
      }
    }, 2000)
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [fm, body, attachments, editing.fileId])

  // Режим тела: live-редактор для редактируемой локализации, иначе просмотр.
  const initialEditorMode: "live" | "preview" = editable ? "live" : "preview"

  // Вход в режим редактирования раскрывает поля frontmatter.
  React.useEffect(() => {
    if (editing.mode === "edit") setFmOpen(true)
  }, [editing.mode])

  function cancelEdit() {
    if (!activeFile) return
    editsCache.current.delete(activeFile.id)
    setFm(activeFile.frontmatter)
    setBody(activeFile.body)
    setAttachments(activeFile.attachments)
    setEditMode("view")
  }

  function onFmChange(patch: Partial<Frontmatter>) {
    setFm((prev) => ({ ...prev, ...patch }))
  }

  function validate(): string[] {
    const m: string[] = []
    if (!fm.number.trim()) {
      m.push("Номер дефекта")
    } else if (existingNumbers.includes(fm.number)) {
      m.push("Номер уже существует — используйте «Уточнить локализацию»")
    }
    if (!fm.client.trim()) m.push("Клиент")
    if (!fm.type) m.push("Тип")
    if (!fm.environment) m.push("Окружение")
    if (!fm.symptom.trim()) m.push("Симптом")
    if (!fm.scope) m.push("Массовость (scope)")
    if (!fm.author.trim()) m.push("Автор")
    return m
  }

  /** Файлирует локализацию: .tmp → папка базы знаний (или обновление существующей). */
  async function fileToFolder() {
    if (!activeFile) return
    const wasTemp = activeFile.fileName.startsWith(".tmp/")
    const fileName = wasTemp ? "localization.md" : activeFile.fileName
    // номер сохранённой локализации не меняется: он задаёт папку
    const number = wasTemp ? fm.number : activeFile.number
    const next: Localization = {
      ...activeFile,
      number,
      fileName,
      frontmatter: { ...fm, number },
      body,
      attachments,
      updatedAt: Date.now(),
      dirty: true,
    }
    await upsertFile(next)
  }

  async function doSave() {
    if (!activeFile) return
    const wasTemp = activeFile.fileName.startsWith(".tmp/")
    const fileName = wasTemp ? "localization.md" : activeFile.fileName
    const savedId = activeFile.id
    await fileToFolder()
    // Сохранённое состояние уже в store/на диске — кэш правок не нужен,
    // иначе повторное открытие показало бы старую версию.
    editsCache.current.delete(savedId)
    lastFileIdRef.current = null
    // После сохранения возвращаемся в рабочую область.
    closeEditor()
    toast({
      title: wasTemp ? "Сохранено в базу знаний" : "Локализация сохранена",
      description: `${fm.number}/${fileName}`,
    })
  }

  function handleSaveClick() {
    if (!activeFile || !isEditable(activeFile, editing.mode)) return
    const m = validate()
    if (m.length === 0) {
      doSave()
      return
    }
    setMissing(m)
    setAlertOpen(true)
  }

  /** Сохранить как черновик — остаётся в .tmp (только для недооформленных). */
  function saveAsDraft() {
    if (!activeFile) return
    const spaceCode = config.profile.spaceCode || "SPAS"
    const defaultPrefix = `${spaceCode}-`
    const num = fm.number.trim()
    const fileName = num && num !== defaultPrefix ? `.tmp/${num}.md` : activeFile.fileName
    patchFile(activeFile.id, { frontmatter: fm, body, attachments, fileName })
    setAlertOpen(false)
    toast({
      title: "Сохранено как черновик (.tmp)",
      description: "Заполните все поля, чтобы перенести локализацию в базу знаний.",
    })
  }

  // Ctrl/Cmd+S и кнопка «Сохранить» в футере (событие spas:save)
  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault()
        handleSaveClick()
      }
    }
    function onSave() {
      handleSaveClick()
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("spas:save", onSave)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("spas:save", onSave)
    }
  }, [fm, body, attachments])

  // Backspace в TUI-режиме: выход из карточки на список. Только когда фокус
  // вне полей ввода (в CodeMirror/Inputs Backspace редактирует текст) и
  // карточка открыта в режиме просмотра — в редактировании выход терял бы правки.
  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Backspace" || e.altKey || e.ctrlKey || e.metaKey) return
      const el = e.target as HTMLElement | null
      const editable =
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        !!el?.isContentEditable
      if (editable) return
      const st = useStore.getState()
      if (!st.config.tuiMode || st.editing.mode !== "view") return
      e.preventDefault()
      closeEditor()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [closeEditor])

  /** Синхронизация из редактора — тот же сценарий, что из шапки/футера. */
  async function handleSync() {
    await sync()
    const msg = useStore.getState().lastCommitMessage
    toast({ title: "Синхронизировано", description: msg ?? "Нет изменений для отправки" })
  }

  /** Удаление: черновики (.tmp) и уточнения (parentId). Сохранённая
   *  главная локализация из редактора не удаляется. */
  async function handleDelete() {
    if (!activeFile) return
    const deleted = activeFile
    editsCache.current.delete(deleted.id)
    lastFileIdRef.current = null
    setDeleteOpen(false)
    await removeFile(deleted.id)
    closeEditor()
    toast({
      title: deleted.parentId ? "Уточнение удалено" : "Черновик удалён",
      description: deleted.fileName,
    })
  }

  /** Одинаковый набор кнопок сверху и снизу: Сохранить, Синхронизировать, Удалить.
   *  Удалить — только у черновика (.tmp) или уточнения.
   *  sync=false — вариант для нижнего ряда: синхронизация дублируется
   *  кнопкой в футере приложения.
   *  save=false — нижний ряд после «Исходника документа»: «Сохранить» там
   *  дублирует кнопку шапки и футера, оставляем только Удалить. */
  function renderActions(sync = true, save = true) {
    return (
      <>
        {save && editable && (
          <Button size="sm" onClick={handleSaveClick}>
            <Save className="size-4" />
            Сохранить
            <span className="ml-1 hidden text-xs opacity-70 sm:inline">Ctrl+S</span>
          </Button>
        )}
        {sync && (
          <Button variant="outline" size="sm" onClick={handleSync} disabled={syncing}>
            <RefreshCw className={`size-4 ${syncing ? "animate-spin" : ""}`} />
            Синхронизировать
          </Button>
        )}
        {canDelete && (
          <Button
            variant="outline"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="size-4" />
            Удалить
          </Button>
        )}
      </>
    )
  }

  function handleAddProduct(p: string) {
    const cur = readDictionaries(useStore.getState().repoFiles).product
    if (!cur.includes(p)) writeDictionary("product", [...cur, p])
  }
  function handleAddAttachment(a: Attachment) {
    setAttachments((prev) => [...prev, a])
  }

  function handleClarify() {
    if (!activeFile?.number) {
      toast({
        title: "Сначала укажите номер дефекта",
        description: "Уточнение создаётся в папке существующей локализации.",
        variant: "destructive",
      })
      return
    }
    clarify(activeFile.id)
    toast({
      title: "Создано уточнение локализации",
      description: "Frontmatter и шаги воспроизведения скопированы из исходной локализации.",
    })
  }

  function copySource() {
    navigator.clipboard
      .writeText(serializeDocument(fm, body))
      .then(() => toast({ title: "Исходник скопирован" }))
      .catch(() => toast({ title: "Не удалось скопировать", variant: "destructive" }))
  }

  if (!activeFile) {
    return (
      <div className="flex flex-1 items-center justify-center p-10 text-muted-foreground">
        Выберите локализацию в рабочей области.
      </div>
    )
  }

  const serialized = serializeDocument(fm, body)
  const isTmp = activeFile.fileName.startsWith(".tmp/") || !activeFile.number

  return (
    <div className="space-y-3 pb-2">
      {/* Шапка */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" onClick={closeEditor}>
            <ArrowLeft className="size-5" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-base font-semibold">
                {activeFile.number || "Новый черновик"}
              </span>
              {isTmp && <Badge variant="outline">.tmp</Badge>}
              {activeFile.parentId && <Badge variant="secondary">Уточнение</Badge>}
              {activeFile.dirty && (
                <span
                  className="size-2 rounded-full bg-amber-500"
                  title="Несинхронизировано"
                />
              )}
            </div>
            <p className="font-mono text-[11px] text-muted-foreground">
              {activeFile.fileName} · обновлено {fmtTime(activeFile.updatedAt)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isTmp && !editable && (
            <>
              <Button
                size="sm"
                onClick={() => setEditMode("edit")}
              >
                <Pencil className="size-4" />
                Изменить
              </Button>
              <Button variant="outline" size="sm" onClick={handleClarify}>
                <PencilLine className="size-4" />
                Уточнить локализацию
              </Button>
            </>
          )}
          {!isTmp && editable && (
            <Button variant="outline" size="sm" onClick={cancelEdit}>
              Отмена
            </Button>
          )}
          {renderActions()}
        </div>
      </div>

      {/* Вкладки файлов в папке */}
      {folderFiles.length > 1 && (
        <Tabs value={activeFile.id} onValueChange={(v) => openFile(v)}>
          <TabsList className="flex h-auto flex-wrap gap-1">
            {folderFiles.map((f) => (
              <TabsTrigger key={f.id} value={f.id} className="gap-1.5">
                <FileText className="size-3.5" />
                <span className="font-mono text-xs">{f.fileName}</span>
                {f.dirty && <span className="size-1.5 rounded-full bg-amber-500" />}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}

      {/* Форма frontmatter (сворачиваемая) */}
      <Card>
        <Collapsible open={fmOpen} onOpenChange={setFmOpen}>
          <CardHeader className="px-4 py-3">
            <CardTitle className="text-sm">Поля локализации (frontmatter)</CardTitle>
            <CardAction>
              <CollapsibleTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="size-7 rounded-full"
                  aria-label={fmOpen ? "Свернуть" : "Развернуть"}
                >
                  {fmOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                </Button>
              </CollapsibleTrigger>
            </CardAction>
          </CardHeader>
          <CollapsibleContent>
            <CardContent className="px-4 pb-4">
              <FrontmatterForm
                value={fm}
                onChange={onFmChange}
                dictionaries={dictionaries}
                existingNumbers={existingNumbers}
                profileAuthor={profileAuthor}
                onAddProduct={handleAddProduct}
                readOnly={!editable}
                numberLocked={numberLocked}
              />
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {/* Редактор тела — занимает остаток высоты, скроллится внутри */}
      {/* overflow-hidden: скроллбары редактора не выходят за границы блока */}
      <Card className="overflow-hidden">
        <CardHeader className="px-4 py-3">
          <CardTitle className="text-sm">Тело документа (Markdown)</CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          <MarkdownEditor
            key={`${activeFile.id}-${editable}`}
            value={body}
            onChange={setBody}
            attachments={attachments}
            onAddAttachment={handleAddAttachment}
            initialMode={initialEditorMode}
            readOnly={!editable}
          />
        </CardContent>
      </Card>

      {/* Превью исходника */}
      <Collapsible open={showSource} onOpenChange={setShowSource}>
        <Card>
          <CardHeader className="px-4 py-3">
            <CardTitle className="text-sm">Исходник документа</CardTitle>
            <CardAction>
              <CollapsibleTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="size-7 rounded-full"
                  aria-label={showSource ? "Скрыть" : "Показать"}
                >
                  {showSource ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                </Button>
              </CollapsibleTrigger>
            </CardAction>
          </CardHeader>
          <CollapsibleContent>
            <CardContent className="space-y-2 px-4 pb-4">
              <div className="flex justify-end">
                <Button variant="outline" size="sm" onClick={copySource}>
                  <Copy className="size-4" />
                  Копировать
                </Button>
              </div>
              <pre className="max-h-96 overflow-auto rounded-md border bg-muted/50 p-4 text-xs font-mono leading-relaxed">
                {serialized}
              </pre>
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      {/* Нижний набор кнопок — только Удалить (у черновика/уточнения);
          «Сохранить» есть в шапке карточки и в футере приложения,
          синхронизация — в футере. */}
      {canDelete && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
          {renderActions(false, false)}
        </div>
      )}

      {/* Диалог удаления черновика/уточнения */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Trash2 className="size-5 text-destructive" />
              {activeFile?.parentId ? "Удалить уточнение?" : "Удалить черновик?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {activeFile?.parentId
                ? `Уточнение ${activeFile?.fileName} (${activeFile?.number}) будет удалено из базы знаний без возможности восстановления. После удаления откроется рабочая область.`
                : `Черновик ${activeFile?.fileName} будет удалён без возможности восстановления. После удаления откроется рабочая область.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Диалог валидации */}
      <AlertDialog open={alertOpen} onOpenChange={setAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-amber-600 dark:text-amber-400" />
              {isTmp ? "Сохранить как черновик?" : "Нельзя сохранить в базу знаний"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {isTmp
                ? `Черновик останется во временной папке .tmp. Не заполнено: ${missing.join(", ")}.`
                : `Локализация в базе знаний должна быть заполнена полностью. Не заполнено: ${missing.join(", ")}.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Продолжить редактирование</AlertDialogCancel>
            {isTmp && (
              <AlertDialogAction onClick={saveAsDraft}>
                Сохранить как черновик
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
