"""
Script to check analyzer service requirements and provide installation hints.
File is linked in documentation: https://xormon.com/Enhanced-Predictions-troubleshooting.php


Ideal state: fully check all prerequisites to run microservice, run minimal tests

TODO: confirmation of system prerequisites via test
TODO: test: service can run
TODO: test: service can process simple requests

"""
import os
import sys
import subprocess
import traceback
from pathlib import Path
import re
#import argparse
#import pkg_resources
#from pkg_resources import DistributionNotFound, VersionConflict

ANALYZER_PATH = os.path.dirname(os.path.realpath(__file__))
ANALYZER_OWNER = Path(ANALYZER_PATH).owner()

THIS_SCRIPT_PATH = Path(os.path.realpath(__file__)).resolve()

XORMON_APP_DIR = Path(f"{ANALYZER_PATH}/../../..").resolve()
SERVER_NEST_DIR = Path(f"{ANALYZER_PATH}/../..").resolve()

VENV_PATH = Path(f"{ANALYZER_PATH}/../../venv").resolve()
VENV_PYTHON = f"{VENV_PATH}/bin/python3"

REQUIREMENTS_PATH = f"{ANALYZER_PATH}/requirements/requirements.txt"
URL_TROUBLESHOOTING = "https://xormon.com/Enhanced-Predictions-troubleshooting.php"
PYTHON_MIN_MINOR_VERSION = 10
DIRNAME_DOWNLOAD_DESTINATION = "xormon_python_packages"

LINK_XORMON_INSTALLATION_VENV = "https://xormon.com/install-linux.php#xormon"
LINK_SUPPORT_UPLOAD = "upload.xormon.com"

OPTION_DOWNLOAD_STEPS="--package-download-steps"
OPTION_DEBUG_SHOW_ALL_INSTALL_STEPS="--debug-install-steps"


class PythonPlatformInfo:
    def __init__(self):
        self.systemInfo = self.python_platform_info()

        self.python_version = self.systemInfo.get('python', '')
        self.python_version_info = self.systemInfo.get('python_version_info', [0,0,0])
        self.pip_version = self.systemInfo.get('pip', '')
        self.python_compiler = self.systemInfo.get('compiler', '')
        self.platform = self.systemInfo.get('platform', '')
        self.python_implementation = self.systemInfo.get('implementation', '')
        self.machine = self.systemInfo.get('machine', '')

    @staticmethod
    def python_platform_info():
        currentPlatform = {}

        # try blocks are used only to cover abnormal version / installation / older version field names
        try:
            import sys
            currentPlatform.update({'python': sys.version})
            currentPlatform.update({'python_version_info': sys.version_info})
        except Exception:
            traceback.print_exc()

        try:
            import pip
            currentPlatform.update({'pip': pip.__version__})
        except Exception:
            traceback.print_exc()

        try:
            import platform
            currentPlatform.update({'platform': platform.platform()})
            #currentPlatform.update({'system': platform.system()})
            currentPlatform.update({'implementation': platform.python_implementation()})
            currentPlatform.update({'machine': platform.machine()})
            currentPlatform.update({'compiler': platform.python_compiler()})
            #currentPlatform.update({'architecture': platform.architecture()})
        except Exception:
            traceback.print_exc()

        return currentPlatform

    def __str__(self):
        info = "System info:\n"
        for name, value in self.systemInfo.items():
            info += f"  {name}: {value}\n"
        return info


def is_v1_capable():
    """Check libraries installed in virtual environment. Print missing if any.
    True = Prediction prerequisites are met.
    """
    dependencies_v1 = [
      'numpy',
      'pandas',
      'psycopg2-binary',
      'SQLAlchemy',
      'sqlalchemy-timescaledb',
      'urllib3',
    ]

    # venv packages
    current_packages = subprocess.check_output([VENV_PYTHON, '-m', 'pip', 'freeze'])
    installed_packages = [r.decode().split('==')[0] for r in current_packages.split()]

    # venv python is v1 capable
    missing_v1 = set(dependencies_v1)-set(installed_packages)
    if bool(missing_v1):
        print("Packages v1: \nMissing:", missing_v1)
        return False
    else:
        print("Packages v1: OK")
        return True


def is_v2_capable():
    """Check libraries installed in virtual environment. Print missing if any.
    True = Prediction and anomaly detection prerequisites are met.
    """
    dependencies_v2 = [
      'numpy',
      'pandas',
      'psycopg2-binary',
      'SQLAlchemy',
      'sqlalchemy-timescaledb',
      'urllib3',

      #'scipy',
      #'statsmodels',
      'matplotlib',

      'uvicorn',
      'fastapi',
      'requests',

      'pydantic',
    ]

    # venv packages
    current_packages = subprocess.check_output([VENV_PYTHON, '-m', 'pip', 'freeze'])
    installed_packages = [r.decode().split('==')[0] for r in current_packages.split()]

    # venv python is v2 capable
    missing_v2 = set(dependencies_v2)-set(installed_packages)
    if bool(missing_v2):
        print("Packages v2:\nMissing:", missing_v2)
        return False
    else:
        print("Packages v2: OK")
        return True


class InstallationInfo():
    def __init__(self):
        pass

    @staticmethod
    def restart_xormon_command():
        message = f"su - {ANALYZER_OWNER} # or your default XorMon application user  \n\n"
        message += f"cd {XORMON_APP_DIR} \n"
        message += f"./xormon.sh restart \n"
        return message

    @staticmethod
    def restart_xormon_steps():
        message = "Restart XorMon: \n\n"
        message += InstallationInfo().restart_xormon_command()
        return message

    @staticmethod
    def follow_troubleshooting():
        message = f"Follow troubleshooting page {URL_TROUBLESHOOTING}"
        return message

    @staticmethod
    def contact_support_message():
        message = f"In case you did not find solution, please contact our support and send us logs via {LINK_SUPPORT_UPLOAD} \n"
        message += "XorMon UI -> settings -> Logs -> Support logs -> follow the form "
        return message

    #@staticmethod
    #def venv_installation_steps():
    #    message = "Run following commands (under XorMon default user) to install necessary Python libraries:\n\n"
    #    return message

    @staticmethod
    def package_installation_steps():
        message = "Run following commands (under XorMon default user) to install necessary Python libraries:\n\n"
        message += f"su - {ANALYZER_OWNER} # or your default XorMon application user\n\n"
        message += f"{VENV_PYTHON} -m pip install --upgrade pip \n"
        message += f"{VENV_PYTHON} -m pip install -r {REQUIREMENTS_PATH} \n"
        return message

    @staticmethod
    def use_proxy_hint():
        message = "Note, that package installation requires connection to the internet. You can use internal proxy in case of connection errors during standard installation: \n\n"
        message += f"su - {ANALYZER_OWNER} # or your default XorMon application user\n\n"
        message += f"{VENV_PYTHON} -m pip install --proxy http://<username>:<password>@<hostname>:<port> --upgrade pip \n"
        message += f"{VENV_PYTHON} -m pip install --proxy http://<username>:<password>@<hostname>:<port> -r {REQUIREMENTS_PATH} \n"
        return message

    @staticmethod
    def hint_offline_install():
        """
        """
        message = "If your machine is not connected to the internet and you cannot use proxy, run following command to generate further instructions: \n\n"
        message += f"python3 {THIS_SCRIPT_PATH} {OPTION_DOWNLOAD_STEPS} \n"
        return message

    @staticmethod
    def offline_package_install_steps():
        """ Use standard pip methods to install missing libraries without internet access.

        Download python wheels on connective machine,
        then move them to target machine and install following generated steps.

        """
        systemInfo = PythonPlatformInfo()
        if(systemInfo.python_version_info[0]==0
            or systemInfo.machine == ''
            or systemInfo.platform == ''):
            # validity problem, do not show this section
            return ""

        # expect linux
        if not re.match("[Ll]inux", systemInfo.platform):
            # non-linux platform, do not show this section
            return "Not Linux Distribution."
        else:
            pass

        # use multiple manylinux tags - allows wide coverage, keep until you find exception
        download_command = ""
        download_command += f"python3 -m pip download "
        download_command += f"--only-binary=:all: "
        download_command += f"--platform manylinux_2_28_{systemInfo.machine} "
        download_command += f"--platform manylinux2014_{systemInfo.machine} "
        download_command += f"--python-version 3.{systemInfo.python_version_info[1]}.{systemInfo.python_version_info[2]} "
        download_command += f"--dest {DIRNAME_DOWNLOAD_DESTINATION} "
        download_command += f"-r {REQUIREMENTS_PATH} "

        install_command = f"su - {ANALYZER_OWNER} # or your default XorMon application user\n\n"
        install_command += f"cd {SERVER_NEST_DIR} \n"
        install_command += f"venv/bin/python3 -m pip install --no-index --find-links=path/to/{DIRNAME_DOWNLOAD_DESTINATION}/ -r microservices/analyzer/requirements/requirements.txt  \n"

        message = "Following are steps to install Python packages manually.\n\n"
        message += f"1. Run command below on machine connected to the internet to download libraries to ./{DIRNAME_DOWNLOAD_DESTINATION}/ directory: \n\n"
        message += download_command
        message += "\n\n"
        message += f"2. Move {DIRNAME_DOWNLOAD_DESTINATION} directory to XorMon server and install it (fill path/to/dir): \n\n"
        message += install_command
        message += "\n\n"
        message += f"3. {InstallationInfo().restart_xormon_steps()}"
        message += "\n\n"
        message += "4. Check requirements: \n\n"
        message += f"python3 {THIS_SCRIPT_PATH}  \n"
        message += "\n"

        return message

def show_all_installation_messages():
    """ Function for manual check of corectness of all installation messages. """
    method_list = [func for func in dir(InstallationInfo) if callable(getattr(InstallationInfo, func)) and not func.startswith("__")]
    for method in method_list:
        print("========================================\n", method, "\n========================================")
        print(getattr(InstallationInfo(), method)())
        print()
    return method_list


if __name__ == '__main__':
    #parser = argparse.ArgumentParser(description='Analyzer service check.\n')
    #parser.add_argument(f'{OPTION_DOWNLOAD_STEPS}', dest='download_steps', action='store_true', help='')
    #parser.set_defaults(feature=True)
    #args = parser.parse_args()

    if (sys.argv.__len__()==2):
        if sys.argv[1]==OPTION_DOWNLOAD_STEPS:
            print(InstallationInfo().offline_package_install_steps())
            exit()
        if sys.argv[1]==OPTION_DEBUG_SHOW_ALL_INSTALL_STEPS:
            method_list = show_all_installation_messages()
            exit()


    # Python and platform
    platformInfo = PythonPlatformInfo()
    print(platformInfo)

    if (platformInfo.python_version_info[0] < 3
        or platformInfo.python_version_info[1] < PYTHON_MIN_MINOR_VERSION):
        print(f"Consider upgrade to Python>=3.{PYTHON_MIN_MINOR_VERSION}")


    # Virtual Environment
    venv_dir = Path(VENV_PATH)
    if venv_dir.is_dir():
        print("Python virtual environment found.")
    else:
        print("Python virtual environment not found!")
        print(f"Follow steps to install Python virtual environment at {LINK_XORMON_INSTALLATION_VENV}")
        print(f"If problems persist, follow troubleshooting page {URL_TROUBLESHOOTING}")
        exit()


    # Libraries
    installed_libs_versioned = subprocess.check_output([VENV_PYTHON, '-m', 'pip', 'list'])
    print(f"Installed packages:")
    print(installed_libs_versioned.decode())

    v1_capable = is_v1_capable()
    v2_capable = is_v2_capable()
    print()

    if not v1_capable or not v2_capable:
        print("--------------------------------------------------------------")
        print("Missing libraries detected!")
        print("--------------------------------------------------------------")

        if v1_capable and not v2_capable:
            print("Please update Python packages to enable anomaly detection functionality.\n")

    if not v1_capable or not v2_capable:
        print("1.", InstallationInfo().package_installation_steps())
        print()
        print("2. (Optional)", InstallationInfo().use_proxy_hint())
        print("3. re-check requirements:\n")
        print(f"python3 {THIS_SCRIPT_PATH} \n")
        print("4.", InstallationInfo().hint_offline_install())
        print(f"5. In case problems persist, please contact our support and send us logs via {LINK_SUPPORT_UPLOAD} ")
        print("XorMon UI -> settings -> Logs -> Support logs -> follow the form \n")

    if v1_capable and v2_capable:
        print("====================================\nRequirements status: OK\n====================================\n")
        print("Restart XorMon if you just finished installation:\n")
        print(InstallationInfo().restart_xormon_command(), "\n")
        print(f"If you still experience any problems, please contact our support and send us logs via {LINK_SUPPORT_UPLOAD} ")
        print("XorMon UI -> settings -> Logs -> Support logs -> follow the form \n")



