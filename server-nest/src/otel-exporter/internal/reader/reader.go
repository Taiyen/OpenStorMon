package reader

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const schema = "metrics"

// item_id is part of it because thousands of rows share one bucket value.
type Cursor struct {
	LastTime   *time.Time
	LastItemID string
}

type Row struct {
	Time   time.Time
	ItemID string
	Values map[string]float64
}

type Reader struct {
	pool *pgxpool.Pool
}

func New(pool *pgxpool.Pool) *Reader {
	return &Reader{pool: pool}
}

// the plan describes views TableGenerator may never have created
func (r *Reader) Exists(ctx context.Context, table string) (bool, error) {
	var reg *string
	err := r.pool.QueryRow(ctx, `SELECT to_regclass($1)::text`, schema+"."+table).Scan(&reg)
	if err != nil {
		return false, err
	}
	return reg != nil, nil
}

func (r *Reader) Columns(ctx context.Context, table string) (map[string]bool, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT column_name FROM information_schema.columns
		WHERE table_schema = $1 AND table_name = $2`, schema, table)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := map[string]bool{}
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, err
		}
		out[name] = true
	}
	return out, rows.Err()
}

// Newest bucket one source has written. Must stay scoped to a single collector:
// globally "a newer bucket exists so the previous is final" is false, since
// devices sharing a table have latencies differing by many minutes.
func (r *Reader) Frontier(ctx context.Context, table string, itemIDs []string) (time.Time, bool, error) {
	var newest *time.Time
	err := r.pool.QueryRow(ctx,
		`SELECT max(bucket) FROM `+schema+`.`+table+` WHERE item_id = ANY($1)`, itemIDs).Scan(&newest)
	if err != nil {
		return time.Time{}, false, fmt.Errorf("frontier %s: %w", table, err)
	}
	if newest == nil {
		return time.Time{}, false, nil
	}
	return *newest, true, nil
}

func (r *Reader) LoadCursor(ctx context.Context, destinationID, table, hostcfgID, mode string) (Cursor, error) {
	var c Cursor
	err := r.pool.QueryRow(ctx, `
		SELECT last_time, coalesce(last_item_id, '')
		FROM otel_export_cursors
		WHERE otel_destination_id = $1 AND table_name = $2 AND hostcfg_id = $3 AND mode = $4`,
		destinationID, table, hostcfgID, mode).Scan(&c.LastTime, &c.LastItemID)
	if err == pgx.ErrNoRows {
		return Cursor{}, nil
	}
	return c, err
}

// Called only after a successful push, so an outage delays rather than loses data.
func (r *Reader) SaveCursor(ctx context.Context, destinationID, table, hostcfgID, mode string, c Cursor) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO otel_export_cursors
			(otel_destination_id, table_name, hostcfg_id, mode, last_time, last_item_id, last_success, updated)
		VALUES ($1, $2, $3, $4, $5, $6, now(), now())
		ON CONFLICT (otel_destination_id, table_name, hostcfg_id, mode) DO UPDATE
		SET last_time = $5, last_item_id = $6, last_success = now(),
		    last_error = NULL, updated = now()`,
		destinationID, table, hostcfgID, mode, c.LastTime, c.LastItemID)
	return err
}

func (r *Reader) SaveError(ctx context.Context, destinationID, table, hostcfgID, mode, message string) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO otel_export_cursors
			(otel_destination_id, table_name, hostcfg_id, mode, last_error, updated)
		VALUES ($1, $2, $3, $4, $5, now())
		ON CONFLICT (otel_destination_id, table_name, hostcfg_id, mode) DO UPDATE
		SET last_error = $5, updated = now()`,
		destinationID, table, hostcfgID, mode, message)
	return err
}

// Pages rows after the cursor and strictly below ceiling.
func (r *Reader) Read(
	ctx context.Context,
	table, timeColumn string,
	columns []string,
	itemIDs []string,
	c Cursor,
	ceiling time.Time,
	limit int,
) ([]Row, Cursor, error) {
	if len(columns) == 0 || len(itemIDs) == 0 {
		return nil, c, nil
	}

	quoted := make([]string, len(columns))
	for i, name := range columns {
		quoted[i] = `"` + name + `"`
	}

	where := fmt.Sprintf(`item_id = ANY($1) AND "%s" < $2`, timeColumn)
	args := []any{itemIDs, ceiling}
	if c.LastTime != nil {
		// row-value comparison, so a batch ending mid-bucket resumes inside it
		where = fmt.Sprintf(`("%s", item_id) > ($3, $4) AND `+where, timeColumn)
		args = append(args, *c.LastTime, c.LastItemID)
	}

	query := fmt.Sprintf(
		`SELECT "%s", item_id, %s FROM %s.%s WHERE %s ORDER BY "%s", item_id LIMIT %d`,
		timeColumn, strings.Join(quoted, ", "), schema, table, where, timeColumn, limit,
	)

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, c, fmt.Errorf("read %s: %w", table, err)
	}
	defer rows.Close()

	out := make([]Row, 0, limit)
	next := c

	for rows.Next() {
		values := make([]any, len(columns)+2)
		var ts time.Time
		var itemID string
		values[0] = &ts
		values[1] = &itemID
		floats := make([]*float64, len(columns))
		for i := range columns {
			values[i+2] = &floats[i]
		}

		if err := rows.Scan(values...); err != nil {
			return nil, c, fmt.Errorf("scan %s: %w", table, err)
		}

		row := Row{Time: ts, ItemID: itemID, Values: make(map[string]float64, len(columns))}
		for i, name := range columns {
			if floats[i] != nil {
				row.Values[name] = *floats[i]
			}
		}

		out = append(out, row)
		next = Cursor{LastTime: &ts, LastItemID: itemID}
	}

	return out, next, rows.Err()
}
