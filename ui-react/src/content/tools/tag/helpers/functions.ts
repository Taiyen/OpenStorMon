import type { Class, IHwTypeBase, Item, ItemGroupPreview, Subsystem } from '@dto/architecture.dto'
import type { ItemGroup, ParentRegex } from '@dto/customGroup.dto'
import { Tag } from '@dto/tag.dto'
import type { CSSProperties } from 'react'
import { ThemeUtil } from 'src/util/ThemeUtil'
import type { DynamicRuleBody, PendingDynamicRule, RuleSummaryInput, TagValueRule } from '../interfaces/interface'

export const UNSAVED_TAG_MESSAGE = 'You have unsaved Tag changes!'

// Same marker as unsaved rows in AliasesTable; a function so a theme switch applies without reload.
export const newItemStyle = (): CSSProperties =>
  ({ fontStyle: 'italic', fontWeight: 'bolder', ...(ThemeUtil.isDarkMode() && { color: 'var(--xm-color-warning)' }) })

interface DynamicRuleInput {
  cls: string
  hw_type?: string
  subsystem: string
  rule: ItemGroup
}

const nonBlank = (values?: string[]): string[] => (values ?? []).filter((value) => value?.trim())

const nonEmpty = <T>(values: T[]): T[] | undefined => (values.length ? values : undefined)

const sanitizeParents = (parents: ItemGroup['parents']): ItemGroup['parents'] | undefined => {
  if (!parents) return undefined
  const item_ids = nonEmpty(parents.item_ids ?? [])
  const regex = nonEmpty((parents.regex ?? []).filter((entry: ParentRegex) => entry.regex?.trim() && entry.subsystem))
  if (!item_ids && !regex) return undefined
  return { intersection: parents.intersection, ...(item_ids && { item_ids }), ...(regex && { regex }) }
}

const sanitizeExclude = (exclude: ItemGroup['exclude']): ItemGroup['exclude'] | undefined => {
  const regex = nonEmpty(nonBlank(exclude?.regex))
  const item_ids = nonEmpty(exclude?.item_ids ?? [])
  if (!regex && !item_ids) return undefined
  return { ...(regex && { regex }), ...(item_ids && { item_ids }) }
}

export const buildDynamicRuleBody = ({ cls, hw_type, subsystem, rule }: DynamicRuleInput): DynamicRuleBody | null => {
  const regex = nonBlank(rule.regex)
  if (!regex.length) return null
  const parents = sanitizeParents(rule.parents)
  const exclude = sanitizeExclude(rule.exclude)
  return {
    class: cls,
    ...(hw_type && { hw_type }),
    subsystem,
    rule: { regex, ...(parents && { parents }), ...(exclude && { exclude }) },
  }
}

export const toRuleSummaryInput = ({ body }: PendingDynamicRule): RuleSummaryInput => ({
  class: body.class,
  hw_type: body.hw_type ?? null,
  subsystem: body.subsystem,
  rule: body.rule,
})

/** Preview request for the items a rule matches, with the scope the backend stored. */
export const toRulePreview = ({ class: cls, hw_type, subsystem, rule }: RuleSummaryInput): ItemGroupPreview => ({
  ...rule,
  class: cls,
  hw_type: hw_type ?? undefined,
  subsystem: subsystem ?? '',
})

/** Parent and exclude item ids of saved rules, which the rules list returns without labels. */
export const collectRuleItemIds = (rules: TagValueRule[]): string[] => [
  ...new Set(rules.flatMap(({ rule }) => [...(rule?.parents?.item_ids ?? []), ...(rule?.exclude?.item_ids ?? [])])),
]

interface RuleLabelLookups {
  classes: Pick<Class, 'class' | 'label'>[] | undefined
  hwTypes: IHwTypeBase[] | undefined
  subsystems: Subsystem[] | undefined
}

interface RuleViewLookups extends RuleLabelLookups {
  itemLabels: Record<string, string>
}

export interface RuleLabels {
  classLabel: string
  hwTypeLabel: string
  subsystemLabel: string
}

type RuleScope = Pick<RuleSummaryInput, 'class' | 'hw_type' | 'subsystem'>

const findSubsystemLabel = (rule: RuleScope, subsystems: Subsystem[] | undefined): string =>
  subsystems?.find((o) => o.subsystem === rule.subsystem && (rule.hw_type ? o.hw_type === rule.hw_type : o.class === rule.class))
    ?.label ?? rule.subsystem ?? ''

export const getRuleLabels = (rule: RuleScope, { classes, hwTypes, subsystems }: RuleLabelLookups): RuleLabels => ({
  classLabel: classes?.find((o) => o.class === rule.class)?.label ?? rule.class,
  hwTypeLabel: rule.hw_type ? hwTypes?.find((o) => o.hw_type === rule.hw_type)?.label ?? rule.hw_type : '',
  subsystemLabel: findSubsystemLabel(rule, subsystems),
})

export interface RuleView extends RuleLabels {
  regex: string[]
  parents: string[]
  parentsJoin: 'AND' | 'OR'
  exclude: string[]
}

export const getRuleView = (rule: RuleSummaryInput, lookups: RuleViewLookups): RuleView => {
  const { parents, exclude, regex } = rule.rule ?? {}
  const itemLabel = (itemId: string): string => lookups.itemLabels[itemId] ?? itemId
  const parentRegex = (parents?.regex ?? [])
    .map((entry) => `${findSubsystemLabel({ ...rule, subsystem: entry.subsystem }, lookups.subsystems)}: ${entry.regex}`)
  return {
    ...getRuleLabels(rule, lookups),
    regex: regex ?? [],
    parents: [...(parents?.item_ids ?? []).map(itemLabel), ...parentRegex],
    parentsJoin: parents?.intersection ? 'AND' : 'OR',
    exclude: [...(exclude?.regex ?? []), ...(exclude?.item_ids ?? []).map(itemLabel)],
  }
}

const toColumnPath = (dataIndex: unknown): (string | number)[] | null => {
  if (typeof dataIndex === 'string' || typeof dataIndex === 'number') return [dataIndex]
  return Array.isArray(dataIndex) ? (dataIndex as (string | number)[]) : null
}

const hasCellValue = (row: object, path: (string | number)[]): boolean => {
  const value = path.reduce<unknown>((node, key) => (node as Record<string | number, unknown> | null | undefined)?.[key], row)
  return Array.isArray(value) ? value.length > 0 : value != null && value !== ''
}

/** Drops data columns no row fills; columns without a dataIndex path always stay. */
export const hideEmptyColumns = <C extends { dataIndex?: unknown }>(columns: C[], rows: readonly object[]): C[] => {
  if (!rows.length) return columns
  return columns.filter(({ dataIndex }) => {
    const path = toColumnPath(dataIndex)
    return !path || rows.some((row) => hasCellValue(row, path))
  })
}

export const isStaticItem = (item: Item): boolean => item.is_dynamic !== true

/** Adds manually picked items; an added item that a rule already brings in becomes static. */
export const mergeStaticItems = (current: Item[], added: Item[]): Item[] => {
  const seen = new Set<string>()
  return [...current.filter(isStaticItem), ...added, ...current.filter((item) => !isStaticItem(item))].filter((item) => {
    if (seen.has(item.item_id)) return false
    seen.add(item.item_id)
    return true
  })
}

export const isValidateTagLabel = (value: string, state: Tag[]): boolean =>
  state.some((element) => element.label === value)

export const truncateForConfirm = (text: string, maxLength = 10): string => {
  if (!text) return ''
  return text.length > maxLength
    ? ` ${text.slice(0, 3)}...${text.slice(text.length - 6)}`
    : ` ${text}`
}

export const isValidTitleTag = () => {
  const regex = /^[a-zA-Z0-9_&@,.À-ÖØ-öø-ÿěščřžýáíéúůňďťĚŠČŘŽÝÁÍÉÚŮŇĎŤа-яА-ЯІі\s-]+$/

  return {
    validator: function (_, value: string) {
      if (regex.test(value)) {
        return Promise.resolve()
      }
      return Promise.reject(new Error('Valid characters: alphanumeric with diacritic _ & @ , . -'))
    },
  }
}
