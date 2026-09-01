import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { MorpheusPage } from '../../base/MorpheusPage';
import { Summary } from '../../../Summary';

export class MorpheusClusterSummaryPage extends MorpheusPage {
  protected async renderContent(): Promise<Tab<Box>[]> {
    const summary = await new Summary(this.itemId, this.request).gen();
    return summary ? [summary] : [];
  }

  protected async getPageTitle(): Promise<string> {
    return 'Cluster Summary';
  }
}
