import { Button, Card, Col, Row } from 'antd';
import { FC } from 'react';
import { FaAt, FaBook, FaQuestionCircle } from 'react-icons/fa';
import { ThemeUtil } from "src/util/ThemeUtil";
import './Support.less';

const Support: FC = () => {

  return <Row className='xm-support' gutter={[6, 6]}>
    <Col span={12}>
      <Card style={{ height: '100%' }}>
        <h1>Free Support</h1>
        <p>
          Community{' '}
          <a href='https://forum.xorux.com/' target='_blank' className='xm-support-link'>
            forum
          </a>{' '}or <a href="https://www.reddit.com/r/XorMon/" target="_blank" className='xm-support-link'>Reddit</a>{' '}
          with our expert staff contributions.
        </p>
        <p style={{ marginTop: 22 }}>
          If you need to secure our response within 1 business day, you may consider{' '}
          <a
            href='https://xormon.com/support-ng.php'
            target='_blank'
            className='xm-support-link'
          >
            Premium Support.
          </a>
        </p>
      </Card>
    </Col>
    <Col span={12}>
      <Card style={{ height: '100%' }}>
        <h1>Premium Support</h1>
        <p>
          Customers under support get the{' '}
          <a href='https://xormon.com/support-ng.php' target='_blank' className='xm-support-link'>
            Enterprise edition
          </a>{' '}
          of the product with additional functionalities and extended support.
        </p>
        <a href='https://xormon.com/quote-form-ng.php' target='_blank'>
          <Button type='primary' style={{ width: '100%', marginTop: '4px', height: '35px' }}>
            Get a quote
          </Button>
        </a>
      </Card>
    </Col>
    <Col span={24}>
      <Card className='xm-support-card'>
        <FaQuestionCircle className={ThemeUtil.isDarkMode() ? 'xm-icon dark-mode' : 'xm-icon'} />
        <span className='xm-support-span'>
          Do you have problem configuring Xorux products to your needs? Please check{' '}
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
          Still in trouble? Send us the issue description with products version information to{' '}
          <a href='mailto:support@xorux.com' className='xm-support-link'>
            support@xorux.com
          </a>.
        </span>
      </Card>
    </Col>
  </Row>
}

export default Support
