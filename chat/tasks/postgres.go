package tasks

import (
	postgresLock "github.com/nkonev/dcron/plugin/lock/postgres_pgx5"
	promstats "github.com/nkonev/dcron/plugin/statistics/prometheus"

	"github.com/prometheus/client_golang/prometheus"
	"nkonev.name/chat/db"

	"github.com/nkonev/dcron"
	"nkonev.name/chat/logger"
)

func Scheduler(dba *db.DB, lgr *logger.LoggerWrapper, promreg *prometheus.Registry) (*dcron.Cron, error) {
	return dcron.NewCron(
		postgresLock.WithPool(dba.Pool),
		dcron.WithSLog(lgr),
		promstats.WithPrometheusStatistics(promstats.WithRegisterer(promreg)),
	), nil
}
