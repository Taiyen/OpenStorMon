import { DATE_DAY, DATE_MONTH, DAYS_DATA, MONTHS_DATA } from '../../exporter/helpers/ExporterDates'

const childrenDataDay = DAYS_DATA.map((e) => {
  return {
    title: e,
    value: DATE_DAY[e],
    key: DATE_DAY[e],
  }
})
const treeDataDay = [
  {
    title: 'All',
    value: 'All',
    key: 'All',
    children: childrenDataDay,
  },
]

export const treeDayProps = {
  treeData: treeDataDay,
  treeCheckable: true,
  treeDefaultExpandAll: true,
  placeholder: 'Please select group',
  style: {
    width: '100%',
  },
}

const childrenDataMonth = MONTHS_DATA.map((e) => {
  return {
    title: e,
    value: DATE_MONTH[e],
    key: DATE_MONTH[e],
  }
})

const treeMonthData = [
  {
    title: 'All',
    value: 'All',
    key: 'All',
    children: childrenDataMonth,
  },
]

export const treeMonthProps = {
  treeData: treeMonthData,
  treeCheckable: true,
  treeDefaultExpandAll: true,
  placeholder: 'Please select group',
  style: {
    width: '100%',
  },
}
