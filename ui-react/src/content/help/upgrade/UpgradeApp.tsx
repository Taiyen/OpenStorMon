import UpgradeAppDescription from './components/UpgradeAppDescription'
import UpgradeAppUpload from './components/UpgradeAppUpload'
import './UpgradeApp.less'

const UpgradeApp = () => {
  return (
    <div className="xm-single-page xm-upgrade">
      <UpgradeAppUpload>
        <UpgradeAppDescription />
      </UpgradeAppUpload>
    </div>
  )
}

export default UpgradeApp
