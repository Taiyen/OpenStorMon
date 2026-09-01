#!/bin/bash

PATH=$PATH:/usr/bin:/bin:/usr/local/bin:/opt/freeware/bin
export PATH

LANG=C
export LANG

# No no, it affects date format coming from the HMC in some rare cases, no idea why ....
#if [ `locale 2>/dev/null| grep  LC_NUMERIC| egrep "^C$|US" | wc -l` -eq 0 ]; then
#  # locale LC_NUMERIC might cause a problem in decimal separator, setting to "C"
#  LC_NUMERIC=C
#  export LC_NUMERIC
#fi


# it is necessary as files need to be readable also for WEB server user
umask 022

# Load LPAR2RRD configuration
. `dirname $0`/etc/lpar2rrd.cfg

# Load "magic" setup
if [ -f `dirname $0`/etc/.magic ]; then
  . `dirname $0`/etc/.magic
  if [ ! "$VM_IMAGE"x = "x" ]; then
    if [ $VM_IMAGE -eq 1 ]; then
      echo "Image environment is set"
    fi
  fi
fi

if [ "$INPUTDIR" = "." ]; then
   INPUTDIR=`pwd`
   export INPUTDIR
fi
# echo "73 INPUTDIR $INPUTDIR ----------------"
# 73 INPUTDIR /home/xormon/nextgen/server-nest/microservices/vmware/lpar2rrd ----------------

if [ -f $INPUTDIR/etc/version.txt ]; then
  # actually installed version include patch level (in $version is not patch level)
  version_patch=`cat $INPUTDIR/etc/version.txt|tail -1`
  export version_patch
fi

NGINPUTDIR="$INPUTDIR/../../../logs/vmware"
export NGINPUTDIR

TMPDIR=$INPUTDIR/tmp
export TMPDIR
NGTMPDIR=$NGINPUTDIR/tmp
export NGTMPDIR

ERRLOG="$NGINPUTDIR/logs/error.log-vmware"
# remove old names logs
if [ -f "$ERRLOG-last" ]; then
  rm "$ERRLOG-last"
fi
if [ -f $ERRLOG ]; then
  rm $ERRLOG
fi

ERRLOG="$NGINPUTDIR/logs/vmware-error.log"
ERRLOG_LAST="$NGINPUTDIR/logs/vmware-error-last.log"
export ERRLOG

cd $NGINPUTDIR
# in kB
minimumsize=50000

if [ -f $ERRLOG ]; then
  actualsize=$(du -k "$ERRLOG" | cut -f 1)
  ERR_START=`wc -l $ERRLOG |awk '{print $1}'`
  if [ $actualsize -ge $minimumsize ]; then
    mv "$ERRLOG" "$ERRLOG_LAST"
    ERR_START=0
  fi
else
  ERR_START=0
fi

## Checks
if [ ! -f "$PERL" ]; then
  echo "Set correct path to Perl binary in lpar2rrd.cfg, it does not exist here: $PERL"
  exit 0
fi
if [ x"$DEBUG" = "x" ]; then
  echo "DEBUG does not seem to be set up, correct it in lpar2rrd.cfg"
  exit 0
fi

#
# Load data from VMware
#

# all data from all vCenters must be captured within an hour (real time data)
# paralelize it here (default 100 vcenters)
if [ "$VCENTER_PARALLEL_RUN"x = "x" ]; then
  VCENTER_PARALLEL_RUN=100 # when > 1 then vcenters are processed concurrently
fi

mv $NGINPUTDIR/logs/load_vmware.log $NGINPUTDIR/logs/load_vmware.prev 2>/dev/null

# echo "VI_SERVER ,$VI_SERVER ------------"
if [ -f "$NGINPUTDIR/logs/counter-info$VI_SERVER.txt" ]; then
  mv "$NGINPUTDIR/logs/counter-info$VI_SERVER.txt" "$NGINPUTDIR/logs/counter-info$VI_SERVER.back"
fi

if [ ! -f "$INPUTDIR/../../../../perl-modules/vmware-lib/VMware/VIMRuntime.pm" ]; then
  echo "VMware-vSphere-Perl-SDK is not installed, refer to VMware installation docu on: http://www.lpar2rrd.com/install.htm"
  echo "Exiting VMware load ..."
  exit # break
fi
   $BINDIR/vmware_run.sh &
#
# wait until all HMC and vcenter jobs finish
#

echo "jobs -l vmware : " # just print jobs status
jobs -l
jobs -l >> $NGINPUTDIR/logs/load_vmware.log

for pid in `jobs -l |sed -e 's/+//g' -e 's/-//g'|awk '{print $2}'|egrep -iv "stop|daemon|rrdtool|vi |vim |load.sh"`
do
  if [ -f "$NGTMPDIR/lpar2rrd-daemon.pid" ] ; then
	if [ $pid -eq `cat $NGTMPDIR/lpar2rrd-daemon.pid` ] ; then
      echo "Skipping daemon: $pid" >> $NGINPUTDIR/logs/load_vmware.log
      continue
	fi
  fi
  echo "Waiting for VMware: $pid" >> $NGINPUTDIR/logs/load_vmware.log
  wait $pid >> $NGINPUTDIR/logs/load_vmware.log
done

#
# filter file data/vmware_VMs/vm_uuid_name.txt, where can be appended renamed VMs
#
if [ -f "$NGINPUTDIR/data/vmware_VMs/vm_uuid_name.txt" ]; then
  # ps -ef|grep load_vmware.sh
  poc=`ps -ef|grep load_vmware.sh|wc -l`
  # echo ",$poc," # there are so many jobs as vcenters but run it only once if it is the last vcenter job
  if [ $poc -lt 5 ]; then
    $PERL -w $BINDIR/reduce_vm_names.pl 2>>$ERRLOG | tee -a $NGINPUTDIR/logs/load_vmware.log
	# echo "less than 5"
#  else 
    # echo "more than 4"
  fi
  #$PERL -w $BINDIR/reduce_vm_names.pl 2>>$ERRLOG | tee -a $INPUTDIR/logs/load_vmware.log
fi

#
# Error handling
#

if [ -f $ERRLOG ]; then
  ERR_END=`wc -l $ERRLOG |awk '{print $1}'`
else
  ERR_END=0
fi
ERR_TOT=`expr $ERR_END - $ERR_START`
if [ $ERR_TOT -gt 0 ]; then
  echo "An error occured in lpar2rrd, check $ERRLOG and output of load.sh"
  echo ""
  echo "$ tail -$ERR_TOT $ERRLOG"
  echo ""
  tail -$ERR_TOT $ERRLOG
  #date >> $ERRLOG
fi

if [ -d "$NGINPUTDIR/logs" ]; then
  if [ -f "$NGINPUTDIR/load.out" ]; then
    cp -p "$NGINPUTDIR/load.out" "$NGINPUTDIR/logs"
    chmod 755 "$NGINPUTDIR/logs/load.out"
  fi
fi

# echo "pstree kill all child processes"
pstree -A -p $$ | grep -Eow "[0-9]+" | xargs kill >/dev/null 2>&1 
edate=`date`
echo "date end all VM: $edate"
exit 0
