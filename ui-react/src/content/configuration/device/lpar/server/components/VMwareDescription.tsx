import { FC } from 'react'

const VMwareDescription: FC = () => {
  return (
    <>
      <h1 className='xm-vmware-title'>VMware configuration</h1>
      <p className='xm-vmware-paragraph'>
        <b>VMware Perl SDK</b> is not yet installed.
      </p>
      <p className='xm-vmware-paragraph-nomargin'>
        Due to licensing restrictions, we can&rsquo;t redistribute the SDK.
      </p>
      <p className='xm-vmware-paragraph'>
        Download the latest{' '}
        <a href='https://developer.vmware.com/web/sdk/7.0/vsphere-perl' target='_blank'>
          <b>VMware Perl SDK</b>
        </a>{' '}
        from the VMware website to your computer.
      </p>
      <p className='xm-vmware-paragraph-nomargin'>
        Downloading the SDK requires an active VMware account.
      </p>
      <p className='xm-vmware-paragraph-nomargin'>Both 32-bit and 64-bit versions should work.</p>
      <p className='xm-vmware-paragraph-nomargin'>
        Chose the file type *.tar.gz, VMware-vSphere-Perl-SDK-&lt;version&gt;-&lt;arch&gt;.tar.gz
      </p>
      <p className='xm-vmware-paragraph-bottomargin'>
        Upload and install the SDK using the form below:
      </p>
    </>
  )
}

export default VMwareDescription
