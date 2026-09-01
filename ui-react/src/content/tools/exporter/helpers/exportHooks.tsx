import { FormInstance } from "antd"
import { useEffect, useRef } from "react"

export function useRuleEvent(
  form: FormInstance,
  path01: string | string[],
  path02: string | string[]
) {
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (containerRef.current === null) {
      return
    }

    const handleRuleEvent = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      const title = target.textContent
      const tag = target.tagName
      const icon = target.dataset.icon
      const label = target.getAttribute("aria-label")
      const inputType = target.getAttribute("type")
      if (
        title === "Add Item" ||
        title === "Add Parent" ||
        tag === "SPAN" ||
        icon === "close" ||
        icon === "delete" ||
        label === "delete" ||
        inputType === "checkbox"
      ) {
        form.setFieldValue(path01, undefined)
        form.setFieldValue(path02, undefined)
      }
    }

    containerRef.current.addEventListener("click", handleRuleEvent)

    return () => {
      containerRef?.current?.removeEventListener("click", handleRuleEvent)
    }
  }, [])
  return containerRef
}
