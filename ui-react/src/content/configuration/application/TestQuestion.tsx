import type { XbotModelSmoke } from "@dto/pyxbot-agent.dto";
import { Card, Space, Spin } from "antd";
import { FC, useEffect, useState } from "react";
import { Log } from "src/service/log.service";
import { askTestQuestion, ModelTestResult, smokeSummary } from "./modelTest";

/** Asks the question once mounted (a new Test press mounts it anew) and says the whole test's outcome. */
const TestQuestion: FC<{ checkMessage: string }> = ({ checkMessage }) => {
  const [smoke, setSmoke] = useState<XbotModelSmoke | null>();
  useEffect(() => {
    const aborter = new AbortController();
    // never rejects: a lost connection comes back as a failed question
    void askTestQuestion(aborter.signal).then((asked) => {
      if (asked === null) {
        return;
      }
      setSmoke(asked);
      // a wrong or missing answer to the question is no pass, whatever the check said
      if (smokeSummary(asked).tone === "success") {
        Log.success('AI test passed. ' + checkMessage);
      } else {
        Log.warn('AI test: the model works, but see the answer to the test question. ' + checkMessage);
      }
    });
    return () => aborter.abort();
  }, [checkMessage]);
  return <Card title="Test question">
    {smoke
      ? <ModelTestResult smoke={smoke} />
      : <Space><Spin size="small" />Asking the saved model a question about this XorMon…</Space>}
  </Card>;
};

export default TestQuestion;
