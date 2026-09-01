import { FormInstance } from "antd"
import { FC, useContext } from "react"
import XmRule from "src/component/selectItems/XmRule"
import XmPreviewRuleForm from "../../../../component/previewRuleForm/XmPreviewRuleForm"
import { FormContext } from "../context/contextReporter"
import { IUpdateReportItem } from "../interface/iReporterItemsModal"

interface Props {
  formItems: FormInstance<IUpdateReportItem>
  classValue: string
}

const ReporterItemsRuleForm: FC<Props> = ({ formItems, classValue }) => {
  const isRuleVisible = classValue?.length > 0 && formItems.getFieldValue('subsystem')?.length > 0

  return (
    <div
      className='xm-reporter-form-rule'
    >
      {isRuleVisible && (
        <>
          <XmRule cls={classValue} hw_type={formItems.getFieldValue('hw_type')} subsystem={formItems.getFieldValue('subsystem')} mountPoint={['rule']} additionalApiParams={{ items: { select: { withDeleted: true } } }} />
          <XmPreviewRuleForm style={{ marginRight: 18 }} />
        </>
      )}
    </div>
  )
}

export default ReporterItemsRuleForm
