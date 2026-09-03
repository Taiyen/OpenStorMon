import { Button, Card, Col, Row } from 'antd';
import { FC } from 'react';
import { FaAt, FaBook, FaQuestionCircle } from 'react-icons/fa';
import { ThemeUtil } from "src/util/ThemeUtil";
import './Support.less';

const Support: FC = () => {

  return <Row className='xm-support' gutter={[6, 6]}>
    <Col span={12}>
      <Card style={{ height: '100%' }}>
        <h1>OpenStorMon support status</h1>
        <p>
          OpenStorMon is independently maintained and does not include official Xorux support.
        </p>
        <p style={{ marginTop: 22 }}>
          Use the private project issue tracker and your internal operating procedure for this build.
        </p>
      </Card>
    </Col>
    <Col span={12}>
      <Card style={{ height: '100%' }}>
        <h1>Upstream resources</h1>
        <p>
          The upstream XorMon community and commercial resources apply to official upstream releases,
          not to OpenStorMon modifications.
        </p>
        <a href='https://github.com/Taiyen/OpenStorMon/issues' target='_blank'>
          <Button type='primary' style={{ width: '100%', marginTop: '4px', height: '35px' }}>
            Open project issues
          </Button>
        </a>
      </Card>
    </Col>
    <Col span={24}>
      <Card className='xm-support-card'>
        <FaQuestionCircle className={ThemeUtil.isDarkMode() ? 'xm-icon dark-mode' : 'xm-icon'} />
        <span className='xm-support-span'>
          For inherited configuration behavior, consult the upstream XorMon{' '}
          <a href='https://xormon.com/install-ng.php' target='_blank' className='xm-support-link'>
            installation guide
          </a>{' '}
          and try latest version available.
        </span>
      </Card>
    </Col>
    <Col span={24}>
      <Card className='xm-support-card'>
        <FaBook className={ThemeUtil.isDarkMode() ? 'xm-icon dark-mode' : 'xm-icon'} />
        <span className='xm-support-span'>
          Are you not sure about how to use specific functionality? Try to find out in{' '}
          <a
            href='https://xormon.com/documentation-ng.php'
            target='_blank'
            className='xm-support-link'
          >
            documentation
          </a>.
        </span>
      </Card>
    </Col>
    <Col span={24}>
      <Card className='xm-support-card'>
        <FaAt className={ThemeUtil.isDarkMode() ? 'xm-icon dark-mode' : 'xm-icon'} />
        <span className='xm-support-span'>
          Report OpenStorMon-specific problems in the private{' '}
          <a href='https://github.com/Taiyen/OpenStorMon/issues' target='_blank' className='xm-support-link'>
            issue tracker
          </a>.
        </span>
      </Card>
    </Col>
  </Row>
}

export default Support
