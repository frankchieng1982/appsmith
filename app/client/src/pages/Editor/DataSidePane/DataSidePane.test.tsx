import React from "react";
import "@testing-library/jest-dom";
import { screen, fireEvent, within } from "@testing-library/react";
import { DataSidePane } from "./DataSidePane";
import { datasourceFactory } from "test/factories/DatasourceFactory";
import { getIDETestState } from "test/factories/AppIDEFactoryUtils";
import { PostgresFactory } from "test/factories/Actions/Postgres";
import type { DefaultRootState } from "react-redux";
import { render, store as reduxStore } from "test/testUtils";
import { getDatasourceUsageCountForApp } from "ee/selectors/entitiesSelector";
import { IDE_TYPE } from "ee/IDE/Interfaces/IDETypes";
import { DatasourceTestStatus, type Datasource } from "entities/Datasource";
import { Provider from "react-redux";

const ENV_ID = "65fc11feb48e3e52a6d91d34";

const productsDS = datasourceFactory().build({
  name: "Products",
  id: "products-ds-id",
});
const usersDS = datasourceFactory().build({ name: "Users", id: "users-ds-id" });
const ordersDS = datasourceFactory().build({
  name: "Orders",
  id: "orders-ds-id",
});
const usersAction1 = PostgresFactory.build({
  datasource: {
    id: usersDS.id,
  },
});
const usersAction2 = PostgresFactory.build({
  datasource: {
    id: usersDS.id,
  },
});
const ordersAction1 = PostgresFactory.build({
  datasource: {
    id: ordersDS.id,
  },
});

function createDatasourceWithTestStatus(
  id: string,
  name: string,
  testStatus: DatasourceTestStatus,
  testErrorMessage?: string,
): Datasource {
  const baseDS = datasourceFactory().build({ id, name });
  return {
    ...baseDS,
    datasourceStorages: {
      [ENV_ID]: {
        ...baseDS.datasourceStorages[ENV_ID],
        testStatus,
        testedAt: testStatus !== DatasourceTestStatus.NEVER_TESTED ? new Date().toISOString() : undefined,
        testErrorMessage,
      },
    },
  };
}

describe("DataSidePane", () => {
  it("renders the ds and count by using the dsUsageMap passed as props", () => {
    const state = getIDETestState({
      actions: [usersAction1, usersAction2, ordersAction1],
      datasources: [productsDS, usersDS, ordersDS],
    }) as DefaultRootState;

    const dsUsageMap = getDatasourceUsageCountForApp(state, IDE_TYPE.App);

    render(<DataSidePane dsUsageMap={dsUsageMap} />, {
      url: "/app/untitled-application-1/page1-678a356f18346f618bc2c80a/edit/datasource/users-ds-id",
      initialState: state,
    });

    expect(screen.getByText("Databases")).toBeInTheDocument();

    expect(screen.getAllByRole("listitem")).toHaveLength(3);

    expect(screen.getAllByRole("listitem")[0].textContent).toContain(
      "Products",
    );
    expect(screen.getAllByRole("listitem")[0].textContent).toContain(
      "No queries in this app",
    );

    expect(screen.getAllByRole("listitem")[1].textContent).toContain("Users");
    expect(screen.getAllByRole("listitem")[1].textContent).toContain(
      "2 queries in this app",
    );

    expect(screen.getAllByRole("listitem")[2].textContent).toContain("Orders");
    expect(screen.getAllByRole("listitem")[2].textContent).toContain(
      "1 queries in this app",
    );
  });

  describe("Datasource Health Status Filtering", () => {
    const successDS = createDatasourceWithTestStatus(
      "success-ds-id",
      "SuccessDB",
      DatasourceTestStatus.SUCCESS,
    );
    const failedDS = createDatasourceWithTestStatus(
      "failed-ds-id",
      "FailedDB",
      DatasourceTestStatus.FAILED,
      "Connection timeout",
    );
    const untestedDS = createDatasourceWithTestStatus(
      "untested-ds-id",
      "UntestedDB",
      DatasourceTestStatus.NEVER_TESTED,
    );

    it("shows all datasources when filter is 'ALL'", () => {
      const state = getIDETestState({
        datasources: [successDS, failedDS, untestedDS],
      }) as DefaultRootState;

      const dsUsageMap = getDatasourceUsageCountForApp(state, IDE_TYPE.App);

      render(<DataSidePane dsUsageMap={dsUsageMap} />, {
        url: "/app/untitled-application-1/page1-678a356f18346f618bc2c80a/edit/datasource/success-ds-id",
        initialState: state,
      });

      expect(screen.getByText("SuccessDB")).toBeInTheDocument();
      expect(screen.getByText("FailedDB")).toBeInTheDocument();
      expect(screen.getByText("UntestedDB")).toBeInTheDocument();
    });

    it("shows only failed datasources when filter is 'FAILED'", () => {
      const state = getIDETestState({
        datasources: [successDS, failedDS, untestedDS],
      }) as DefaultRootState;

      const dsUsageMap = getDatasourceUsageCountForApp(state, IDE_TYPE.App);

      render(<DataSidePane dsUsageMap={dsUsageMap} />, {
        url: "/app/untitled-application-1/page1-678a356f18346f618bc2c80a/edit/datasource/success-ds-id",
        initialState: state,
      });

      const filterButton = screen.getByTestId("datasource-filter-button");
      fireEvent.click(filterButton);

      const failedOption = screen.getByTestId("filter-option-failed");
      fireEvent.click(failedOption);

      expect(screen.queryByText("SuccessDB")).not.toBeInTheDocument();
      expect(screen.getByText("FailedDB")).toBeInTheDocument();
      expect(screen.queryByText("UntestedDB")).not.toBeInTheDocument();
    });

    it("shows only untested datasources when filter is 'NEVER_TESTED'", () => {
      const state = getIDETestState({
        datasources: [successDS, failedDS, untestedDS],
      }) as DefaultRootState;

      const dsUsageMap = getDatasourceUsageCountForApp(state, IDE_TYPE.App);

      render(<DataSidePane dsUsageMap={dsUsageMap} />, {
        url: "/app/untitled-application-1/page1-678a356f18346f618bc2c80a/edit/datasource/success-ds-id",
        initialState: state,
      });

      const filterButton = screen.getByTestId("datasource-filter-button");
      fireEvent.click(filterButton);

      const untestedOption = screen.getByTestId("filter-option-untested");
      fireEvent.click(untestedOption);

      expect(screen.queryByText("SuccessDB")).not.toBeInTheDocument();
      expect(screen.queryByText("FailedDB")).not.toBeInTheDocument();
      expect(screen.getByText("UntestedDB")).toBeInTheDocument();
    });

    it("updates filter list when datasource test status changes (FAILED -> SUCCESS)", () => {
      const initialFailedDS = createDatasourceWithTestStatus(
        "changing-ds-id",
        "ChangingDB",
        DatasourceTestStatus.FAILED,
        "Connection failed",
      );

      const state = getIDETestState({
        datasources: [initialFailedDS],
      }) as DefaultRootState;

      const dsUsageMap = getDatasourceUsageCountForApp(state, IDE_TYPE.App);

      const { rerender } = render(<DataSidePane dsUsageMap={dsUsageMap} />, {
        url: "/app/untitled-application-1/page1-678a356f18346f618bc2c80a/edit/datasource/changing-ds-id",
        initialState: state,
      });

      const filterButton = screen.getByTestId("datasource-filter-button");
      fireEvent.click(filterButton);

      const failedOption = screen.getByTestId("filter-option-failed");
      fireEvent.click(failedOption);

      expect(screen.getByText("ChangingDB")).toBeInTheDocument();

      const updatedSuccessDS = createDatasourceWithTestStatus(
        "changing-ds-id",
        "ChangingDB",
        DatasourceTestStatus.SUCCESS,
      );

      const newState = getIDETestState({
        datasources: [updatedSuccessDS],
      }) as DefaultRootState;

      rerender(
        <Provider store={reduxStore}>
          <DataSidePane
            dsUsageMap={getDatasourceUsageCountForApp(newState, IDE_TYPE.App)}
          />
        </Provider>,
      );

      reduxStore.dispatch({
        type: "FETCH_DATASOURCES_SUCCESS",
        payload: [updatedSuccessDS],
      });

      expect(screen.queryByText("ChangingDB")).not.toBeInTheDocument();
      expect(
        screen.getByText("没有匹配筛选条件的数据源"),
      ).toBeInTheDocument();
    });

    it("updates filter list when datasource test status changes (NEVER_TESTED -> FAILED)", () => {
      const initialUntestedDS = createDatasourceWithTestStatus(
        "new-ds-id",
        "NewDB",
        DatasourceTestStatus.NEVER_TESTED,
      );

      const state = getIDETestState({
        datasources: [initialUntestedDS],
      }) as DefaultRootState;

      const dsUsageMap = getDatasourceUsageCountForApp(state, IDE_TYPE.App);

      render(<DataSidePane dsUsageMap={dsUsageMap} />, {
        url: "/app/untitled-application-1/page1-678a356f18346f618bc2c80a/edit/datasource/new-ds-id",
        initialState: state,
      });

      const filterButton = screen.getByTestId("datasource-filter-button");
      fireEvent.click(filterButton);

      const failedOption = screen.getByTestId("filter-option-failed");
      fireEvent.click(failedOption);

      expect(screen.queryByText("NewDB")).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId("datasource-filter-button"));

      const untestedOption = screen.getByTestId("filter-option-untested");
      fireEvent.click(untestedOption);

      expect(screen.getByText("NewDB")).toBeInTheDocument();
    });
  });

  describe("Datasource Health Status Display", () => {
    it("displays correct status badge for SUCCESS status", () => {
      const successDS = createDatasourceWithTestStatus(
        "success-test-id",
        "SuccessTestDB",
        DatasourceTestStatus.SUCCESS,
      );

      const state = getIDETestState({
        datasources: [successDS],
      }) as DefaultRootState;

      const dsUsageMap = getDatasourceUsageCountForApp(state, IDE_TYPE.App);

      render(<DataSidePane dsUsageMap={dsUsageMap} />, {
        url: "/app/untitled-application-1/page1-678a356f18346f618bc2c80a/edit/datasource/success-test-id",
        initialState: state,
      });

      const statusBadge = screen.getByTestId(
        "datasource-status-badge-success-test-id",
      );
      expect(statusBadge).toHaveTextContent("正常");
    });

    it("displays correct status badge for FAILED status", () => {
      const failedDS = createDatasourceWithTestStatus(
        "failed-test-id",
        "FailedTestDB",
        DatasourceTestStatus.FAILED,
        "Connection error",
      );

      const state = getIDETestState({
        datasources: [failedDS],
      }) as DefaultRootState;

      const dsUsageMap = getDatasourceUsageCountForApp(state, IDE_TYPE.App);

      render(<DataSidePane dsUsageMap={dsUsageMap} />, {
        url: "/app/untitled-application-1/page1-678a356f18346f618bc2c80a/edit/datasource/failed-test-id",
        initialState: state,
      });

      const statusBadge = screen.getByTestId(
        "datasource-status-badge-failed-test-id",
      );
      expect(statusBadge).toHaveTextContent("失败");
    });

    it("displays correct status badge for NEVER_TESTED status", () => {
      const untestedDS = createDatasourceWithTestStatus(
        "untested-test-id",
        "UntestedTestDB",
        DatasourceTestStatus.NEVER_TESTED,
      );

      const state = getIDETestState({
        datasources: [untestedDS],
      }) as DefaultRootState;

      const dsUsageMap = getDatasourceUsageCountForApp(state, IDE_TYPE.App);

      render(<DataSidePane dsUsageMap={dsUsageMap} />, {
        url: "/app/untitled-application-1/page1-678a356f18346f618bc2c80a/edit/datasource/untested-test-id",
        initialState: state,
      });

      const statusBadge = screen.getByTestId(
        "datasource-status-badge-untested-test-id",
      );
      expect(statusBadge).toHaveTextContent("未测试");
    });
  });
});
