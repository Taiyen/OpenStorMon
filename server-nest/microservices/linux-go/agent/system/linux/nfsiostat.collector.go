package linux

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/utils"
	"regexp"
	"strings"
	"time"
)

var (
	mountRegex      = regexp.MustCompile(`^.* mounted on (.*):$`)
	dataRegex       = regexp.MustCompile(`^\s*([\d.]+)\s+([\d.]+)\s+[\d.]+\s+(\d+)\s+\([\d.]+%\)\s+[\d.]+\s+([\d.]+)`)
	secondDataRegex = regexp.MustCompile(`^\s*([\d.]+)\s+([\d.]+)\s+[\d.]+\s+(\d+)\s+\([\d.]+%\)\s+[\d.]+\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+\([\d.]+%\)$`)
)

type LinuxNFSCollector struct {
	extendables.SystemUUID
	logger     *logger.Logger
	canCollect bool
}

func NewLinuxNFSCollector(UUID string) *LinuxNFSCollector {
	return &LinuxNFSCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		logger:     logger.GetLogger("linux_nfs"),
		canCollect: true,
	}
}

func (c *LinuxNFSCollector) TryInit() error {
	return nil
}

func (c *LinuxNFSCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityNFS)
}

func (c *LinuxNFSCollector) Name() string {
	return "linux_nfs"
}

type NFSStats struct {
	Mount       string
	ReadOps     string
	ReadKBs     string
	ReadExe     string
	WriteOps    string
	WriteKBs    string
	WriteExe    string
	ReadQueue   string
	ReadErrors  string
	WriteQueue  string
	WriteErrors string
}

func (c *LinuxNFSCollector) Collect() (model.MetricsCollection, []model.Architecture, error) {
	collection := model.NewMetricsCollection()
	var architectures []model.Architecture

	if !c.canCollect {
		c.logger.Debug("Skipping NFS metrics collection because canCollect is false")
		if time.Now().Hour() == 0 && time.Now().Minute() == 0 { //reset canCollect at midnight
			c.canCollect = true
			c.logger.Debug("Setting canCollect to true for NFS metrics collection")
		}
		return collection, architectures, nil
	}

	_, err := utils.ExecuteCmdCommand("/usr/sbin/nfsiostat")
	if err != nil {
		c.canCollect = false
		c.logger.Warn("Failed to execute nfsiostat command: %s. Will skip NFS metrics collection till the next day.", err)
		return collection, architectures, nil
	}

	output, err := utils.ExecuteCmdCommand("/usr/sbin/nfsiostat 30 2")	//30 for now... cos else it takes 2 minutes

	if strings.Contains(output, "No NFS") {
		c.logger.Debug("No NFS mount points were found")
		return nil, nil, nil
	}

	var currentMount string
	var readVals []string
	seenCount := make(map[string]int)
	uuid := ""

	lines := strings.Split(output, "\n")
	//this parsing is from old agent and is blatantly stupid but works for now
	//will change it to spliting by block based on mounted on <mountpoint> later
	//TODO: improve parsing logic
	for _, line := range lines {
		//fmt.Println("Processing line:", line)
		line = strings.TrimSpace(line)

		if matches := mountRegex.FindStringSubmatch(line); len(matches) > 0 {
			currentMount = matches[1]
			uuid = c.UUID + "_" + strings.ToLower(utils.CreateHashKey("Linux"+currentMount))
			//fmt.Println("Processing NFS mount point:", currentMount)
			if _, exists := seenCount[currentMount]; !exists {
				seenCount[currentMount] = 1
				readVals = nil
				continue
			} else {
				seenCount[currentMount] += 1
			}
			continue
		}

		if seenCount[currentMount] < 2 {

			continue
		}

		if line == "" || strings.HasPrefix(line, "read:") || strings.HasPrefix(line, "write:") {
			//fmt.Println("Skipping line:", line)

			continue
		}

		if data := dataRegex.FindStringSubmatch(line); len(data) > 0 {
			c.logger.Debug("Parsed data line for mount %s: %v", currentMount, data)

			ops := data[1]
			kbs := data[2]
			retrans := data[3]
			exe := data[4]
			//fmt.Println("Parsed data line:", line)
			if readVals == nil {
				readVals = []string{ops, kbs, retrans, exe}
			} else {
				nfsMetricSet := model.NewMetricSet()
				//nfsMetricSet.AddMetricValue("mount", currentMount)
				nfsMetricSet.AddMetricValue("read_iops", readVals[0])
				nfsMetricSet.AddMetricValue("read_data", readVals[1])
				nfsMetricSet.AddMetricValue("read_retrans", readVals[2])
				nfsMetricSet.AddMetricValue("read_exec_ms", readVals[3])
				nfsMetricSet.AddMetricValue("write_iops", ops)
				nfsMetricSet.AddMetricValue("write_data", kbs)
				nfsMetricSet.AddMetricValue("write_retrans", retrans)
				nfsMetricSet.AddMetricValue("write_exec_ms", exe)
				collection.AddEntity(uuid, nfsMetricSet)

				c.logger.Debug("Collected NFS metrics for mount %s: %v", currentMount, nfsMetricSet)

				arch := model.NewBasicArchitecture(
					uuid,
					currentMount,
					"linux",
					"nfs_iostat",
					"linux",
				)
				arch.AddParent(c.UUID)
				architectures = append(architectures, arch)
				readVals = nil
			}
		} else if data := secondDataRegex.FindStringSubmatch(line); len(data) > 0 {
			c.logger.Debug("Parsed second data line for mount %s: %v", currentMount, data)
			//fmt.Println("Parsed second data line:", line)
			ops := data[1]
			kbs := data[2]
			retrans := data[3]
			exe := data[4]
			queue := data[5]
			errors := data[6]

			if readVals == nil {
				readVals = []string{ops, kbs, retrans, exe, queue, errors}
			} else {
				nfsMetricSet := model.NewMetricSet()
				//nfsMetricSet.AddMetricValue("mount", currentMount)
				nfsMetricSet.AddMetricValue("read_iops", readVals[0])
				nfsMetricSet.AddMetricValue("read_data", readVals[1])
				nfsMetricSet.AddMetricValue("read_retrans", readVals[2])
				nfsMetricSet.AddMetricValue("read_exec_ms", readVals[3])
				nfsMetricSet.AddMetricValue("read_queue_ms", readVals[4])
				nfsMetricSet.AddMetricValue("read_errors", readVals[5])
				nfsMetricSet.AddMetricValue("write_iops", ops)
				nfsMetricSet.AddMetricValue("write_data", kbs)
				nfsMetricSet.AddMetricValue("write_retrans", retrans)
				nfsMetricSet.AddMetricValue("write_exec_ms", exe)
				nfsMetricSet.AddMetricValue("write_queue_ms", queue)
				nfsMetricSet.AddMetricValue("write_errors", errors)

				collection.AddEntity(uuid, nfsMetricSet)

				arch := model.NewBasicArchitecture(
					uuid,
					currentMount,
					"linux",
					"nfs_iostat",
					"linux",
				)
				arch.AddParent(c.UUID)
				architectures = append(architectures, arch)
				readVals = nil
			}
		}
	}

	fmt.Printf("Collection: %+v\n", collection)

	return collection, architectures, nil

}
