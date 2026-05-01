import React, { useCallback, useEffect, useMemo, useState } from "react";
import styled from "styled-components";
import {
  Button,
  EntityGroupsList,
  Flex,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Text,
} from "@appsmith/ads";
import { useSelector } from "react-redux";
import {
  getDatasources,
  getDatasourcesGroupedByPluginCategory,
  getPluginImages,
  getPlugins,
} from "ee/selectors/entitiesSelector";
import history from "utils/history";
import { datasourcesEditorIdURL, integrationEditorURL } from "ee/RouteBuilder";
import { getSelectedDatasourceId } from "ee/navigation/FocusSelectors";
import { get } from "lodash";
import CreateDatasourceButton from "./CreateDatasourceButton";
import { useLocation } from "react-router";
import {
  createMessage,
  DATA_PANE_TITLE,
  DATASOURCE_BLANK_STATE_CTA,
  DATASOURCE_LIST_BLANK_DESCRIPTION,
} from "ee/constants/messages";
import PaneHeader from "IDE/Components/PaneHeader";
import { INTEGRATION_TABS } from "constants/routes";
import type { DefaultRootState } from "react-redux";
import { getCurrentAppWorkspace } from "ee/selectors/selectedWorkspaceSelectors";
import { useFeatureFlag } from "utils/hooks/useFeatureFlag";
import { FEATURE_FLAG } from "ee/entities/FeatureFlag";
import { getHasCreateDatasourcePermission } from "ee/utils/BusinessFeatures/permissionPageHelpers";
import { EmptyState } from "@appsmith/ads";
import { getAssetUrl } from "ee/utils/airgapHelpers";
import { getCurrentBasePageId } from "selectors/editorSelectors";
import PremiumFeatureTag from "components/editorComponents/PremiumFeatureTag";
import { PluginType } from "entities/Plugin";
import { selectFeatureFlagCheck } from "ee/selectors/featureFlagsSelectors";
import type { Datasource, DatasourceStorage } from "entities/Datasource";
import { DatasourceTestStatus } from "entities/Datasource";
import { getCurrentEnvironmentId } from "ee/selectors/environmentSelectors";

const PaneBody = styled.div`
  padding: var(--ads-v2-spaces-3) 0;
  height: calc(100vh - 150px);
  overflow-y: auto;
`;

const DatasourceIcon = styled.img`
  height: 16px;
  width: 16px;
`;

const FilterContainer = styled.div`
  padding: var(--ads-v2-spaces-2) var(--ads-v2-spaces-3);
  background: var(--ads-v2-color-gray-50);
  border-bottom: 1px solid var(--ads-v2-color-border);
  display: flex;
  align-items: center;
  gap: var(--ads-v2-spaces-2);
`;

const HealthStatusDot = styled.div<{ status: DatasourceTestStatus }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;

  ${(props) => {
    switch (props.status) {
      case DatasourceTestStatus.SUCCESS:
        return `background-color: var(--ads-v2-color-fg-success);`;
      case DatasourceTestStatus.FAILED:
        return `background-color: var(--ads-v2-color-fg-error);`;
      default:
        return `background-color: var(--ads-v2-color-fg-muted);`;
    }
  }}
`;

const StatusBadge = styled.div<{ status: DatasourceTestStatus }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border-radius: var(--ads-v2-border-radius);
  font-size: 11px;
  font-weight: 500;

  ${(props) => {
    switch (props.status) {
      case DatasourceTestStatus.SUCCESS:
        return `
          background-color: var(--ads-v2-color-bg-success-subtle);
          color: var(--ads-v2-color-fg-success);
        `;
      case DatasourceTestStatus.FAILED:
        return `
          background-color: var(--ads-v2-color-bg-error-subtle);
          color: var(--ads-v2-color-fg-error);
        `;
      default:
        return `
          background-color: var(--ads-v2-color-bg-muted);
          color: var(--ads-v2-color-fg-muted);
        `;
    }
  }}
`;

enum FilterOption {
  ALL = "ALL",
  FAILED = "FAILED",
  NEVER_TESTED = "NEVER_TESTED",
}

interface DataSidePaneProps {
  dsUsageMap: Record<string, string>;
}

const getStatusLabel = (status: DatasourceTestStatus): string => {
  switch (status) {
    case DatasourceTestStatus.SUCCESS:
      return "正常";
    case DatasourceTestStatus.FAILED:
      return "失败";
    default:
      return "未测试";
  }
};

const getFilterLabel = (filter: FilterOption): string => {
  switch (filter) {
    case FilterOption.ALL:
      return "全部数据源";
    case FilterOption.FAILED:
      return "连接失败";
    case FilterOption.NEVER_TESTED:
      return "未测试";
    default:
      return "全部数据源";
  }
};

export const DataSidePane = (props: DataSidePaneProps) => {
  const { dsUsageMap } = props;
  const basePageId = useSelector(getCurrentBasePageId) as string;
  const [currentSelectedDatasource, setCurrentSelectedDatasource] = useState<
    string | undefined
  >("");
  const [filterOption, setFilterOption] = useState<FilterOption>(FilterOption.ALL);
  const datasources = useSelector(getDatasources);
  const groupedDatasources = useSelector(getDatasourcesGroupedByPluginCategory);
  const pluginImages = useSelector(getPluginImages);
  const plugins = useSelector(getPlugins);
  const location = useLocation();
  const currentEnv = useSelector(getCurrentEnvironmentId);

  const isIntegrationsEnabledForPaid = useSelector((state: DefaultRootState) =>
    selectFeatureFlagCheck(
      state,
      FEATURE_FLAG.license_external_saas_plugins_enabled,
    ),
  );

  const goToDatasource = useCallback((id: string) => {
    history.push(datasourcesEditorIdURL({ datasourceId: id }));
  }, []);

  useEffect(() => {
    setCurrentSelectedDatasource(getSelectedDatasourceId(location.pathname));
  }, [location]);

  const userWorkspacePermissions = useSelector(
    (state: DefaultRootState) =>
      getCurrentAppWorkspace(state).userPermissions ?? [],
  );

  const isFeatureEnabled = useFeatureFlag(FEATURE_FLAG.license_gac_enabled);

  const canCreateDatasource = getHasCreateDatasourcePermission(
    isFeatureEnabled,
    userWorkspacePermissions,
  );

  const addButtonClickHandler = useCallback(() => {
    history.push(
      integrationEditorURL({
        basePageId,
        selectedTab: INTEGRATION_TABS.NEW,
      }),
    );
  }, [basePageId]);

  const blankStateButtonProps = useMemo(
    () => ({
      className: "t--add-datasource-button-blank-screen",
      testId: "t--add-datasource-button-blank-screen",
      text: createMessage(DATASOURCE_BLANK_STATE_CTA),
      onClick: canCreateDatasource ? addButtonClickHandler : undefined,
    }),
    [addButtonClickHandler, canCreateDatasource],
  );

  const shouldShowPremiumTag = useCallback(
    (datasource: Datasource) => {
      const plugin = plugins.find((p) => p.id === datasource.pluginId);

      if (!plugin) return false;

      if (
        plugin.type === PluginType.EXTERNAL_SAAS &&
        !isIntegrationsEnabledForPaid
      ) {
        return true;
      }

      return false;
    },
    [plugins, isIntegrationsEnabledForPaid],
  );

  const getDatasourceTestStatus = useCallback(
    (datasource: Datasource): DatasourceTestStatus => {
      const currentDatasourceStorage: DatasourceStorage | undefined =
        datasource.datasourceStorages[currentEnv];
      return (
        currentDatasourceStorage?.testStatus ?? DatasourceTestStatus.NEVER_TESTED
      );
    },
    [currentEnv],
  );

  const filteredGroupedDatasources = useMemo(() => {
    const filtered: Record<string, Datasource[]> = {};

    for (const [category, datasources] of Object.entries(groupedDatasources)) {
      const filteredDatasources = datasources.filter((datasource) => {
        const status = getDatasourceTestStatus(datasource);

        switch (filterOption) {
          case FilterOption.FAILED:
            return status === DatasourceTestStatus.FAILED;
          case FilterOption.NEVER_TESTED:
            return status === DatasourceTestStatus.NEVER_TESTED;
          default:
            return true;
        }
      });

      if (filteredDatasources.length > 0) {
        filtered[category] = filteredDatasources;
      }
    }

    return filtered;
  }, [groupedDatasources, filterOption, getDatasourceTestStatus]);

  const hasFilteredDatasources = Object.keys(filteredGroupedDatasources).length > 0;

  return (
    <Flex flexDirection="column" height="100%" width="100%">
      <PaneHeader
        rightIcon={
          canCreateDatasource && datasources.length !== 0 ? (
            <CreateDatasourceButton />
          ) : undefined
        }
        title={createMessage(DATA_PANE_TITLE)}
      />
      {datasources.length > 0 && (
        <FilterContainer data-testid="datasource-filter-container">
          <Text kind="body-s" style={{ color: "var(--ads-v2-color-fg-muted)" }}>
            筛选:
          </Text>
          <MenuTrigger>
            <Button
              data-testid="datasource-filter-button"
              kind="secondary"
              size="sm"
            >
              {getFilterLabel(filterOption)}
            </Button>
            <MenuContent
              align="start"
              data-testid="datasource-filter-menu"
              side="bottom"
            >
              <MenuItem
                data-testid="filter-option-all"
                onClick={() => setFilterOption(FilterOption.ALL)}
              >
                全部数据源
              </MenuItem>
              <MenuItem
                data-testid="filter-option-failed"
                onClick={() => setFilterOption(FilterOption.FAILED)}
              >
                连接失败
              </MenuItem>
              <MenuItem
                data-testid="filter-option-untested"
                onClick={() => setFilterOption(FilterOption.NEVER_TESTED)}
              >
                未测试
              </MenuItem>
            </MenuContent>
          </MenuTrigger>
        </FilterContainer>
      )}
      <PaneBody>
        {datasources.length === 0 ? (
          <EmptyState
            button={blankStateButtonProps}
            description={createMessage(DATASOURCE_LIST_BLANK_DESCRIPTION)}
            icon={"datasource-v3"}
          />
        ) : !hasFilteredDatasources ? (
          <Flex
            alignItems="center"
            flexDirection="column"
            gap="spaces-3"
            justifyContent="center"
            padding="spaces-8"
          >
            <Text kind="body-m" style={{ color: "var(--ads-v2-color-fg-muted)" }}>
              没有匹配筛选条件的数据源
            </Text>
            <Button
              kind="secondary"
              onClick={() => setFilterOption(FilterOption.ALL)}
              size="sm"
            >
              显示全部
            </Button>
          </Flex>
        ) : null}
        {hasFilteredDatasources && (
          <EntityGroupsList
            flexProps={{ px: "spaces-3" }}
            groups={Object.entries(filteredGroupedDatasources).map(
              ([key, value]) => {
                return {
                  groupTitle: key,
                  items: value.map((data) => {
                    const testStatus = getDatasourceTestStatus(data);
                    return {
                      id: data.id,
                      title: data.name,
                      startIcon: (
                        <Flex alignItems="center" gap="spaces-2">
                          <DatasourceIcon
                            src={getAssetUrl(pluginImages[data.pluginId])}
                          />
                          <HealthStatusDot
                            data-testid={`datasource-status-${data.id}`}
                            status={testStatus}
                          />
                        </Flex>
                      ),
                      description: get(dsUsageMap, data.id, ""),
                      descriptionType: "block",
                      className: "t--datasource",
                      isSelected: currentSelectedDatasource === data.id,
                      onClick: () => goToDatasource(data.id),
                      rightControl: (
                        <Flex alignItems="center" gap="spaces-2">
                          <StatusBadge
                            data-testid={`datasource-status-badge-${data.id}`}
                            status={testStatus}
                          >
                            <HealthStatusDot status={testStatus} />
                            {getStatusLabel(testStatus)}
                          </StatusBadge>
                          {shouldShowPremiumTag(data) && <PremiumFeatureTag />}
                        </Flex>
                      ),
                    };
                  }),
                  className: "",
                };
              },
            )}
          />
        )}
      </PaneBody>
    </Flex>
  );
};
