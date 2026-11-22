package main

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const maxBindParams = 65535

// PerfBatchSnapshot holds a detached copy of the buffer for lock-free flushing.
type PerfBatchSnapshot struct {
	items            [][]interface{}
	secondTableItems [][]interface{}
}

type PostgresqlBatchInserter struct {
	Batcher[[]interface{}]
	subsystemType    string
	headers          []string
	tableName        string
	secondTableDef   SecondTableDefinition
	datasource       *Datasource
	items            [][]interface{}
	secondTableItems [][]interface{}
}

func NewPostgresqlBatchInserter(subsystemType string, maxBatchSize int, maxBatchIntervalSeconds int, headers []string, tableName string, secondTableDef SecondTableDefinition, datasource *Datasource, ctx context.Context) *Batcher[[]interface{}] {
	if secondTableDef.TableName != "" {
		return &Batcher[[]interface{}]{
			maxBatchSize:            maxBatchSize,
			maxBatchIntervalSeconds: maxBatchIntervalSeconds,
			lastInsertTime:          time.Now().Unix(),
			ctx:                     ctx,
			flusher: &PostgresqlBatchInserter{
				subsystemType:    subsystemType,
				headers:          headers,
				tableName:        tableName,
				secondTableDef:   secondTableDef,
				datasource:       datasource,
				items:            make([][]interface{}, 0, maxBatchSize),
				secondTableItems: make([][]interface{}, 0, maxBatchSize),
			},
			name:                       fmt.Sprintf("PostgresqlBatchInserter_%s", subsystemType),
			batchIntervalOffsetSeconds: 0,
		}
	}
	return &Batcher[[]interface{}]{
		maxBatchSize:            maxBatchSize,
		maxBatchIntervalSeconds: maxBatchIntervalSeconds,
		lastInsertTime:          time.Now().Unix(),
		ctx:                     ctx,
		flusher: &PostgresqlBatchInserter{
			subsystemType:    subsystemType,
			headers:          headers,
			tableName:        tableName,
			secondTableDef:   secondTableDef,
			datasource:       datasource,
			items:            make([][]interface{}, 0, maxBatchSize),
			secondTableItems: nil,
		},
		name:                       fmt.Sprintf("PostgresqlBatchInserter_%s", subsystemType),
		batchIntervalOffsetSeconds: 0,
	}
}

func (pbi *PostgresqlBatchInserter) Append(row []interface{}) {
	pbi.items = append(pbi.items, row)
}

func (pbi *PostgresqlBatchInserter) AppendSecondTable(row []interface{}) {
	pbi.secondTableItems = append(pbi.secondTableItems, row)
}

func (pbi *PostgresqlBatchInserter) ItemsCount() int {
	return len(pbi.items)
}

// SwapBuffer detaches the current items and resets the buffer — called under lock.
func (pbi *PostgresqlBatchInserter) SwapBuffer() any {
	if len(pbi.items) == 0 {
		return nil
	}
	snapshot := &PerfBatchSnapshot{
		items:            pbi.items,
		secondTableItems: pbi.secondTableItems,
	}
	// Allocate new slices reusing the same capacity
	pbi.items = make([][]interface{}, 0, cap(pbi.items))
	if pbi.secondTableItems != nil {
		pbi.secondTableItems = make([][]interface{}, 0, cap(pbi.secondTableItems))
	}
	return snapshot
}

// dedupByPK removes rows sharing the same (time, item_id) primary key, keeping
// the last occurrence. CopyFrom is a raw COPY: it has no ON CONFLICT and is
// all-or-nothing, so a single duplicate PK aborts the entire batch and loses
// every healthy row with it. Rows are [time, item_id, ...] (index 0 and 1).
// Returns the deduped rows and, per item_id, how many rows were dropped — so
// duplicate agent UUIDs surface in the logs instead of silently merging.
func dedupByPK(rows [][]interface{}) ([][]interface{}, map[string]int) {
	seen := make(map[string]int, len(rows)) // pk key -> index in result
	result := make([][]interface{}, 0, len(rows))
	dropped := make(map[string]int)
	for _, row := range rows {
		if len(row) < 2 {
			result = append(result, row)
			continue
		}
		key := fmt.Sprintf("%v|%v", row[0], row[1])
		if idx, ok := seen[key]; ok {
			result[idx] = row // keep last occurrence
			dropped[fmt.Sprintf("%v", row[1])]++
		} else {
			seen[key] = len(result)
			result = append(result, row)
		}
	}
	return result, dropped
}

func logDuplicatePKs(table, which string, dropped map[string]int) {
	total := 0
	ids := make([]string, 0, len(dropped))
	for id, n := range dropped {
		total += n
		ids = append(ids, fmt.Sprintf("%s(x%d)", id, n))
	}
	fmt.Printf("WARNING: dropped %d duplicate (time,item_id) row(s) before %s-table COPY into %s — likely duplicate agent UUIDs. Offending item_ids: %s\n",
		total, which, table, strings.Join(ids, ", "))
}

// FlushSnapshot writes a detached snapshot to the database — called WITHOUT lock.
func (pbi *PostgresqlBatchInserter) FlushSnapshot(snapshot any) error {
	s := snapshot.(*PerfBatchSnapshot)

	// Drop intra-batch duplicate PKs so one duplicate agent UUID can't fail the
	// whole COPY and take every other host's rows down with it.
	if deduped, dropped := dedupByPK(s.items); len(dropped) > 0 {
		logDuplicatePKs(pbi.tableName, "first", dropped)
		s.items = deduped
	}
	if s.secondTableItems != nil {
		if deduped, dropped := dedupByPK(s.secondTableItems); len(dropped) > 0 {
			logDuplicatePKs(pbi.secondTableDef.TableName, "second", dropped)
			s.secondTableItems = deduped
		}
	}

	fmt.Println("Flushing", len(s.items), "rows to database, for table:", pbi.tableName)

	conn, err := pbi.datasource.DBPool.Acquire(context.Background())
	if err != nil {
		return fmt.Errorf("failed to acquire database connection: %v", err)
	}
	defer conn.Release()

	if pbi.secondTableDef.TableName != "" {
		idx := pbi.secondTableDef.ColumnsStartIndex
		firstTableColumns := pbi.BuildCopyFromColumns()[:idx]
		secondTableColumns := pbi.BuildCopyFromColumns()[idx:]

		//add time and item_id to second table columns
		secondTableColumns = append([]string{"time", "item_id"}, secondTableColumns...)

		//insert first table
		copyCount1, err := copyOrInsertIgnoringConflicts(conn.Conn(), pbi.tableName, firstTableColumns, s.items)
		if err != nil {
			fmt.Println("Error occurred while copying data to first table:", err)
			return fmt.Errorf("failed to copy data to first table: %v", err)
		}
		fmt.Printf("Inserted %d rows into %s\n", copyCount1, pbi.tableName)

		//insert second table
		copyCount2, err := copyOrInsertIgnoringConflicts(conn.Conn(), pbi.secondTableDef.TableName, secondTableColumns, s.secondTableItems)
		if err != nil {
			fmt.Println("Error occurred while copying data to second table:", err)
			return fmt.Errorf("failed to copy data to second table: %v", err)
		}
		fmt.Printf("Inserted %d rows into %s\n", copyCount2, pbi.secondTableDef.TableName)
	} else {
		copyCount, err := copyOrInsertIgnoringConflicts(conn.Conn(), pbi.tableName, pbi.BuildCopyFromColumns(), s.items)
		fmt.Println("CopyFrom completed with count:", copyCount, "error:", err)
		if err != nil {
			return fmt.Errorf("failed to copy data to database: %v", err)
		}
		fmt.Printf("Inserted %d rows into %s\n", copyCount, pbi.tableName)
	}

	return nil
}

func copyOrInsertIgnoringConflicts(conn *pgx.Conn, table string, columns []string, rows [][]interface{}) (int64, error) {
	count, err := conn.CopyFrom(context.Background(), pgx.Identifier{"metrics", table}, columns, pgx.CopyFromRows(rows))
	if err == nil || !isUniqueViolation(err) {
		return count, err
	}
	fmt.Printf("WARNING: COPY into %s hit a duplicate (time,item_id) already in the table, retrying with ON CONFLICT DO NOTHING: %v\n", table, err)
	inserted, err := insertIgnoringConflicts(conn, table, columns, rows)
	if err != nil {
		return inserted, err
	}
	fmt.Printf("WARNING: skipped %d row(s) already present in %s\n", int64(len(rows))-inserted, table)
	return inserted, nil
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func insertIgnoringConflicts(conn *pgx.Conn, table string, columns []string, rows [][]interface{}) (int64, error) {
	if len(rows) == 0 || len(columns) == 0 {
		return 0, nil
	}
	quotedColumns := make([]string, len(columns))
	for i, c := range columns {
		quotedColumns[i] = pgx.Identifier{c}.Sanitize()
	}
	prefix := fmt.Sprintf("INSERT INTO %s (%s) VALUES ", pgx.Identifier{"metrics", table}.Sanitize(), strings.Join(quotedColumns, ", "))
	chunkSize := maxBindParams / len(columns)

	var inserted int64
	for start := 0; start < len(rows); start += chunkSize {
		chunk := rows[start:min(start+chunkSize, len(rows))]
		args := make([]interface{}, 0, len(chunk)*len(columns))
		var sb strings.Builder
		sb.WriteString(prefix)
		for i, row := range chunk {
			if len(row) != len(columns) {
				return inserted, fmt.Errorf("row has %d values, expected %d columns for %s", len(row), len(columns), table)
			}
			if i > 0 {
				sb.WriteString(", ")
			}
			sb.WriteByte('(')
			for j, v := range row {
				if j > 0 {
					sb.WriteString(", ")
				}
				args = append(args, v)
				fmt.Fprintf(&sb, "$%d", len(args))
			}
			sb.WriteByte(')')
		}
		sb.WriteString(" ON CONFLICT DO NOTHING")

		tag, err := conn.Exec(context.Background(), sb.String(), args...)
		if err != nil {
			return inserted, err
		}
		inserted += tag.RowsAffected()
	}
	return inserted, nil
}

func (pbi *PostgresqlBatchInserter) OnErrorFileFallback(err error) error {

	//TODO: implement for second table as well

	return err
	// if pbi.items == nil || len(pbi.items) == 0 {
	// 	return fmt.Errorf("No rows to write to fallback file: %s_error_perf_%s.csv", pbi.subsystemType, pbi.subsystemType)
	// }

	// //dump rows to csv file as fallback
	// tmstmp := time.Now().Unix()
	// fallbackFileName := fmt.Sprintf("%d_error_perf_%s.csv", tmstmp, pbi.subsystemType)
	// fallbackErrorFileName := fmt.Sprintf("%d_error_perf_%s.err", tmstmp, pbi.subsystemType)
	// fmt.Println("Creating fallback files:", fallbackFileName, fallbackErrorFileName)

	// //create csv file
	// csvFile, err := os.Create(fallbackFileName)
	// if err != nil {
	// 	return fmt.Errorf("failed to create fallback CSV file: %v", err)
	// }
	// defer csvFile.Close()

	// //write headers
	// csvFile.WriteString(strings.Join(pbi.headers, ";") + "\n")

	// //write rows
	// for _, row := range pbi.items {
	// 	strRow := make([]string, len(row))
	// 	for i, val := range row {
	// 		if val == nil {
	// 			strRow[i] = "NULL"
	// 		} else {
	// 			strRow[i] = fmt.Sprintf("%v", val)
	// 		}
	// 	}
	// 	csvFile.WriteString(strings.Join(strRow, ";") + "\n")
	// }

	// //create error file
	// errFile, err := os.Create(fallbackErrorFileName)
	// if err != nil {
	// 	return fmt.Errorf("failed to create fallback error file: %v", err)
	// }
	// defer errFile.Close()

	// errFile.WriteString(fmt.Sprintf("Error during database insertion: %v\n", err))

	// return nil
}

func (pbi *PostgresqlBatchInserter) BuildCopyFromColumns() []string {
	return pbi.headers
}
