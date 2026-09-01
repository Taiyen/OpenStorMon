package main

import (
	"flag"
	"log"
)

var (
	port        = flag.Int("port", 8164, "The server port (plain)")
	tlsPort     = flag.Int("tls-port", 8165, "The TLS server port")
	controlPort = flag.Int("control-port", defaultControlPort, "The TCP control plane port for runtime config updates")
)

func main() {
	flag.Parse()
	linuxService := NewLinuxService()
	if err := linuxService.Start(*port, *tlsPort, *controlPort); err != nil {
		log.Fatalf("failed to start LinuxService: %v", err)
	}
}
