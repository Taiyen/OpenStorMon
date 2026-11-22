import { Dirent } from "fs";
import { readdir, rm, stat } from "fs/promises";
import * as pathUtils from "path";
import { Reporter } from "./Reporter";

export class ReportFileTools {

    private static async removeIfOldEnough(filePath: string, olderThanDate: Date) {
        try {
            const fileStat = await stat(filePath);
            if (fileStat.ctime >= olderThanDate) {

                return 0;
            }
            await rm(filePath);

            return 1;

        } catch (e) {
            Reporter.winstonLogger.warn(e);

            return 0;
        }
    }


    private static async clearDir(dirPath: string, olderThanDate: Date): Promise<number> {
        const directoryContent: Dirent[] = await readdir(dirPath, { withFileTypes: true });
        const fileDirents = directoryContent.filter(dirent => dirent.isFile());
        const fileFullPaths = fileDirents.map(fileDirent => pathUtils.join(fileDirent.parentPath, fileDirent.name));
        const removePromises = fileFullPaths.map(filePath => ReportFileTools.removeIfOldEnough(filePath, olderThanDate));

        const removed = await Promise.all(removePromises);

        return removed.reduce((a, b) => (a + b), 0);
    }


    static async clearTmpDir(olderThanDate: Date) {
        const removedCount = await ReportFileTools.clearDir(Reporter.getReportTmpPath(), olderThanDate);
        Reporter.winstonLogger.info(`Reporter: ${removedCount} temporary Report files were deleted.`)
    }


    static async clearExportDir(olderThanDate: Date): Promise<number> {
        return ReportFileTools.clearDir(Reporter.getReportPath(), olderThanDate);
    }
}
