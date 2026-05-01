package com.appsmith.server.services;

import com.appsmith.external.models.ActionConfiguration;
import com.appsmith.external.models.ActionExecutionResult;
import com.appsmith.external.models.Datasource;
import com.appsmith.external.models.DatasourceConfiguration;
import com.appsmith.external.models.DatasourceStorage;
import com.appsmith.external.models.DatasourceStorageDTO;
import com.appsmith.external.models.DatasourceTestResult;
import com.appsmith.external.models.DatasourceTestStatus;
import com.appsmith.external.models.TriggerRequestDTO;
import com.appsmith.external.models.TriggerResultDTO;
import com.appsmith.external.plugins.PluginExecutor;
import com.appsmith.server.acl.AclPermission;
import com.appsmith.server.applications.base.ApplicationService;
import com.appsmith.server.constants.FieldName;
import com.appsmith.server.datasources.base.DatasourceService;
import com.appsmith.server.datasourcestorages.base.DatasourceStorageService;
import com.appsmith.server.domains.Application;
import com.appsmith.server.domains.PermissionGroup;
import com.appsmith.server.domains.Plugin;
import com.appsmith.server.domains.User;
import com.appsmith.server.domains.Workspace;
import com.appsmith.server.dtos.PageDTO;
import com.appsmith.server.helpers.PluginExecutorHelper;
import com.appsmith.server.plugins.base.PluginService;
import com.appsmith.server.repositories.NewActionRepository;
import com.appsmith.server.repositories.PermissionGroupRepository;
import com.appsmith.server.repositories.WorkspaceRepository;
import com.appsmith.server.solutions.ApplicationPermission;
import com.appsmith.server.solutions.EnvironmentPermission;
import lombok.extern.slf4j.Slf4j;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.security.test.context.support.WithUserDetails;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static com.appsmith.server.acl.AclPermission.READ_DATASOURCES;
import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@Slf4j
@DirtiesContext
public class DatasourceTestStatusTest {

    @Autowired
    DatasourceService datasourceService;

    @SpyBean
    DatasourceStorageService datasourceStorageService;

    @Autowired
    PluginService pluginService;

    @Autowired
    WorkspaceService workspaceService;

    @Autowired
    WorkspaceRepository workspaceRepository;

    @Autowired
    ApplicationPageService applicationPageService;

    @Autowired
    LayoutActionService layoutActionService;

    @Autowired
    UserService userService;

    @Autowired
    PermissionGroupRepository permissionGroupRepository;

    @MockBean
    PluginExecutorHelper pluginExecutorHelper;

    @Autowired
    EnvironmentPermission environmentPermission;

    @Autowired
    NewActionRepository newActionRepository;

    @Autowired
    ApplicationService applicationService;

    @Autowired
    ApplicationPermission applicationPermission;

    String workspaceId = "";
    private String defaultEnvironmentId;

    @BeforeEach
    public void setup() {
        User apiUser = userService.findByEmail("api_user").block();
        Workspace toCreate = new Workspace();
        toCreate.setName("DatasourceTestStatusTest");

        Workspace workspace =
                workspaceService.create(toCreate, apiUser, Boolean.FALSE).block();
        workspaceId = workspace.getId();
        defaultEnvironmentId = workspaceService
                .getDefaultEnvironmentId(workspaceId, environmentPermission.getExecutePermission())
                .block();
    }

    @AfterEach
    public void cleanup() {
        List<Application> deletedApplications = applicationPermission
                .getDeletePermission()
                .flatMapMany(permission -> applicationService.findByWorkspaceId(workspaceId, permission))
                .flatMap(remainingApplication -> applicationPageService.deleteApplication(remainingApplication.getId()))
                .collectList()
                .block();
        Workspace deletedWorkspace = workspaceService.archiveById(workspaceId).block();
    }

    static class SuccessPluginExecutor implements PluginExecutor {
        @Override
        public Mono<ActionExecutionResult> execute(
                Object connection,
                DatasourceConfiguration datasourceConfiguration,
                ActionConfiguration actionConfiguration) {
            return Mono.just(new ActionExecutionResult());
        }

        @Override
        public Mono<Object> datasourceCreate(DatasourceConfiguration datasourceConfiguration) {
            return Mono.empty();
        }

        @Override
        public void datasourceDestroy(Object connection) {}

        @Override
        public Set<String> validateDatasource(DatasourceConfiguration datasourceConfiguration) {
            return new HashSet<>();
        }

        @Override
        public Mono<DatasourceTestResult> testDatasource(DatasourceConfiguration datasourceConfiguration) {
            return Mono.just(new DatasourceTestResult());
        }

        @Override
        public Mono<TriggerResultDTO> trigger(
                Object connection, DatasourceConfiguration datasourceConfiguration, TriggerRequestDTO request) {
            return Mono.empty();
        }
    }

    static class FailurePluginExecutor implements PluginExecutor {
        private final String errorMessage;

        public FailurePluginExecutor(String errorMessage) {
            this.errorMessage = errorMessage;
        }

        @Override
        public Mono<ActionExecutionResult> execute(
                Object connection,
                DatasourceConfiguration datasourceConfiguration,
                ActionConfiguration actionConfiguration) {
            return Mono.just(new ActionExecutionResult());
        }

        @Override
        public Mono<Object> datasourceCreate(DatasourceConfiguration datasourceConfiguration) {
            return Mono.empty();
        }

        @Override
        public void datasourceDestroy(Object connection) {}

        @Override
        public Set<String> validateDatasource(DatasourceConfiguration datasourceConfiguration) {
            return new HashSet<>();
        }

        @Override
        public Mono<DatasourceTestResult> testDatasource(DatasourceConfiguration datasourceConfiguration) {
            return Mono.just(new DatasourceTestResult(errorMessage));
        }

        @Override
        public Mono<TriggerResultDTO> trigger(
                Object connection, DatasourceConfiguration datasourceConfiguration, TriggerRequestDTO request) {
            return Mono.empty();
        }
    }

    @Test
    @WithUserDetails(value = "api_user")
    public void testDatasourceTestStatusPersistence_OnSuccess() {
        Mockito.when(pluginExecutorHelper.getPluginExecutor(Mockito.any()))
                .thenReturn(Mono.just(new SuccessPluginExecutor()));

        Mono<Datasource> datasourceMono = pluginService.findByPackageName("restapi-plugin")
                .flatMap(plugin -> {
                    Datasource datasource = new Datasource();
                    datasource.setWorkspaceId(workspaceId);
                    datasource.setPluginId(plugin.getId());
                    datasource.setName("test-datasource-success");

                    DatasourceConfiguration datasourceConfiguration = new DatasourceConfiguration();
                    datasourceConfiguration.setUrl("http://test.com");

                    HashMap<String, DatasourceStorageDTO> storages = new HashMap<>();
                    storages.put(
                            defaultEnvironmentId,
                            new DatasourceStorageDTO(null, defaultEnvironmentId, datasourceConfiguration));
                    datasource.setDatasourceStorages(storages);

                    return datasourceService.create(datasource);
                })
                .flatMap(createdDatasource -> {
                    DatasourceStorageDTO storageDTO =
                            createdDatasource.getDatasourceStorages().get(defaultEnvironmentId);
                    storageDTO.setPluginId(createdDatasource.getPluginId());
                    return datasourceService
                            .testDatasource(storageDTO, defaultEnvironmentId)
                            .thenReturn(createdDatasource);
                })
                .flatMap(testedDatasource -> {
                    MultiValueMap<String, String> params = new LinkedMultiValueMap<>();
                    params.add(FieldName.workspaceId, workspaceId);
                    return datasourceService
                            .getAllWithStorages(params)
                            .collectList()
                            .flatMap(datasources -> {
                                for (Datasource ds : datasources) {
                                    if (ds.getName().equals("test-datasource-success")) {
                                        return Mono.just(ds);
                                    }
                                }
                                return Mono.empty();
                            });
                });

        StepVerifier.create(datasourceMono)
                .assertNext(datasource -> {
                    assertThat(datasource).isNotNull();
                    DatasourceStorageDTO storageDTO =
                            datasource.getDatasourceStorages().get(defaultEnvironmentId);
                    assertThat(storageDTO).isNotNull();
                    assertThat(storageDTO.getTestStatus()).isEqualTo(DatasourceTestStatus.SUCCESS);
                    assertThat(storageDTO.getTestedAt()).isNotNull();
                    assertThat(storageDTO.getTestErrorMessage()).isNull();
                })
                .verifyComplete();
    }

    @Test
    @WithUserDetails(value = "api_user")
    public void testDatasourceTestStatusPersistence_OnFailure() {
        Mockito.when(pluginExecutorHelper.getPluginExecutor(Mockito.any()))
                .thenReturn(Mono.just(new FailurePluginExecutor("Connection refused: unable to connect to database")));

        Mono<Datasource> datasourceMono = pluginService.findByPackageName("restapi-plugin")
                .flatMap(plugin -> {
                    Datasource datasource = new Datasource();
                    datasource.setWorkspaceId(workspaceId);
                    datasource.setPluginId(plugin.getId());
                    datasource.setName("test-datasource-failure");

                    DatasourceConfiguration datasourceConfiguration = new DatasourceConfiguration();
                    datasourceConfiguration.setUrl("http://test.com");

                    HashMap<String, DatasourceStorageDTO> storages = new HashMap<>();
                    storages.put(
                            defaultEnvironmentId,
                            new DatasourceStorageDTO(null, defaultEnvironmentId, datasourceConfiguration));
                    datasource.setDatasourceStorages(storages);

                    return datasourceService.create(datasource);
                })
                .flatMap(createdDatasource -> {
                    DatasourceStorageDTO storageDTO =
                            createdDatasource.getDatasourceStorages().get(defaultEnvironmentId);
                    storageDTO.setPluginId(createdDatasource.getPluginId());
                    return datasourceService
                            .testDatasource(storageDTO, defaultEnvironmentId)
                            .thenReturn(createdDatasource);
                })
                .flatMap(testedDatasource -> {
                    MultiValueMap<String, String> params = new LinkedMultiValueMap<>();
                    params.add(FieldName.workspaceId, workspaceId);
                    return datasourceService
                            .getAllWithStorages(params)
                            .collectList()
                            .flatMap(datasources -> {
                                for (Datasource ds : datasources) {
                                    if (ds.getName().equals("test-datasource-failure")) {
                                        return Mono.just(ds);
                                    }
                                }
                                return Mono.empty();
                            });
                });

        StepVerifier.create(datasourceMono)
                .assertNext(datasource -> {
                    assertThat(datasource).isNotNull();
                    DatasourceStorageDTO storageDTO =
                            datasource.getDatasourceStorages().get(defaultEnvironmentId);
                    assertThat(storageDTO).isNotNull();
                    assertThat(storageDTO.getTestStatus()).isEqualTo(DatasourceTestStatus.FAILED);
                    assertThat(storageDTO.getTestedAt()).isNotNull();
                    assertThat(storageDTO.getTestErrorMessage())
                            .contains("Connection refused");
                })
                .verifyComplete();
    }

    @Test
    @WithUserDetails(value = "api_user")
    public void testDatasourceErrorMessageSanitization() {
        String sensitiveErrorMessage =
                "Authentication failed with password=secret123 and token=abc123xyz and api_key=key456";

        Mockito.when(pluginExecutorHelper.getPluginExecutor(Mockito.any()))
                .thenReturn(Mono.just(new FailurePluginExecutor(sensitiveErrorMessage)));

        Mono<Datasource> datasourceMono = pluginService.findByPackageName("restapi-plugin")
                .flatMap(plugin -> {
                    Datasource datasource = new Datasource();
                    datasource.setWorkspaceId(workspaceId);
                    datasource.setPluginId(plugin.getId());
                    datasource.setName("test-datasource-sanitize");

                    DatasourceConfiguration datasourceConfiguration = new DatasourceConfiguration();
                    datasourceConfiguration.setUrl("http://test.com");

                    HashMap<String, DatasourceStorageDTO> storages = new HashMap<>();
                    storages.put(
                            defaultEnvironmentId,
                            new DatasourceStorageDTO(null, defaultEnvironmentId, datasourceConfiguration));
                    datasource.setDatasourceStorages(storages);

                    return datasourceService.create(datasource);
                })
                .flatMap(createdDatasource -> {
                    DatasourceStorageDTO storageDTO =
                            createdDatasource.getDatasourceStorages().get(defaultEnvironmentId);
                    storageDTO.setPluginId(createdDatasource.getPluginId());
                    return datasourceService
                            .testDatasource(storageDTO, defaultEnvironmentId)
                            .thenReturn(createdDatasource);
                })
                .flatMap(testedDatasource -> {
                    MultiValueMap<String, String> params = new LinkedMultiValueMap<>();
                    params.add(FieldName.workspaceId, workspaceId);
                    return datasourceService
                            .getAllWithStorages(params)
                            .collectList()
                            .flatMap(datasources -> {
                                for (Datasource ds : datasources) {
                                    if (ds.getName().equals("test-datasource-sanitize")) {
                                        return Mono.just(ds);
                                    }
                                }
                                return Mono.empty();
                            });
                });

        StepVerifier.create(datasourceMono)
                .assertNext(datasource -> {
                    assertThat(datasource).isNotNull();
                    DatasourceStorageDTO storageDTO =
                            datasource.getDatasourceStorages().get(defaultEnvironmentId);
                    assertThat(storageDTO).isNotNull();
                    assertThat(storageDTO.getTestStatus()).isEqualTo(DatasourceTestStatus.FAILED);

                    String storedError = storageDTO.getTestErrorMessage();
                    assertThat(storedError).doesNotContain("secret123");
                    assertThat(storedError).doesNotContain("abc123xyz");
                    assertThat(storedError).doesNotContain("key456");

                    assertThat(storedError).contains("password=******");
                    assertThat(storedError).contains("token=******");
                    assertThat(storedError).contains("api_key=******");
                })
                .verifyComplete();
    }

    @Test
    @WithUserDetails(value = "api_user")
    public void testDatasourceTestResultReturned_Sanitized() {
        String sensitiveErrorMessage =
                "Connection failed: password=mypassword and api_key=mysecretkey";

        Mockito.when(pluginExecutorHelper.getPluginExecutor(Mockito.any()))
                .thenReturn(Mono.just(new FailurePluginExecutor(sensitiveErrorMessage)));

        Mono<DatasourceTestResult> testResultMono = pluginService.findByPackageName("restapi-plugin")
                .flatMap(plugin -> {
                    Datasource datasource = new Datasource();
                    datasource.setWorkspaceId(workspaceId);
                    datasource.setPluginId(plugin.getId());
                    datasource.setName("test-datasource-return-sanitize");

                    DatasourceConfiguration datasourceConfiguration = new DatasourceConfiguration();
                    datasourceConfiguration.setUrl("http://test.com");

                    HashMap<String, DatasourceStorageDTO> storages = new HashMap<>();
                    storages.put(
                            defaultEnvironmentId,
                            new DatasourceStorageDTO(null, defaultEnvironmentId, datasourceConfiguration));
                    datasource.setDatasourceStorages(storages);

                    return datasourceService.create(datasource);
                })
                .flatMap(createdDatasource -> {
                    DatasourceStorageDTO storageDTO =
                            createdDatasource.getDatasourceStorages().get(defaultEnvironmentId);
                    storageDTO.setPluginId(createdDatasource.getPluginId());
                    return datasourceService.testDatasource(storageDTO, defaultEnvironmentId);
                });

        StepVerifier.create(testResultMono)
                .assertNext(testResult -> {
                    assertThat(testResult).isNotNull();
                    assertThat(testResult.getInvalids()).isNotEmpty();

                    String returnedError = String.join("\n", testResult.getInvalids());
                    assertThat(returnedError).doesNotContain("mypassword");
                    assertThat(returnedError).doesNotContain("mysecretkey");

                    assertThat(returnedError).contains("password=******");
                    assertThat(returnedError).contains("api_key=******");
                })
                .verifyComplete();
    }

    @Test
    @WithUserDetails(value = "api_user")
    public void testDatasourceRetestUpdatesStatus() {
        Mockito.when(pluginExecutorHelper.getPluginExecutor(Mockito.any()))
                .thenReturn(Mono.just(new FailurePluginExecutor("First failure")))
                .thenReturn(Mono.just(new SuccessPluginExecutor()));

        Mono<Datasource> datasourceMono = pluginService.findByPackageName("restapi-plugin")
                .flatMap(plugin -> {
                    Datasource datasource = new Datasource();
                    datasource.setWorkspaceId(workspaceId);
                    datasource.setPluginId(plugin.getId());
                    datasource.setName("test-datasource-retest");

                    DatasourceConfiguration datasourceConfiguration = new DatasourceConfiguration();
                    datasourceConfiguration.setUrl("http://test.com");

                    HashMap<String, DatasourceStorageDTO> storages = new HashMap<>();
                    storages.put(
                            defaultEnvironmentId,
                            new DatasourceStorageDTO(null, defaultEnvironmentId, datasourceConfiguration));
                    datasource.setDatasourceStorages(storages);

                    return datasourceService.create(datasource);
                })
                .flatMap(createdDatasource -> {
                    DatasourceStorageDTO storageDTO =
                            createdDatasource.getDatasourceStorages().get(defaultEnvironmentId);
                    storageDTO.setPluginId(createdDatasource.getPluginId());
                    return datasourceService
                            .testDatasource(storageDTO, defaultEnvironmentId)
                            .thenReturn(createdDatasource);
                })
                .flatMap(failedDatasource -> {
                    MultiValueMap<String, String> params = new LinkedMultiValueMap<>();
                    params.add(FieldName.workspaceId, workspaceId);
                    return datasourceService
                            .getAllWithStorages(params)
                            .collectList()
                            .flatMap(datasources -> {
                                for (Datasource ds : datasources) {
                                    if (ds.getName().equals("test-datasource-retest")) {
                                        return Mono.just(ds);
                                    }
                                }
                                return Mono.empty();
                            });
                })
                .flatMap(failedDatasource -> {
                    assertThat(failedDatasource.getDatasourceStorages()
                                    .get(defaultEnvironmentId)
                                    .getTestStatus())
                            .isEqualTo(DatasourceTestStatus.FAILED);

                    DatasourceStorageDTO storageDTO =
                            failedDatasource.getDatasourceStorages().get(defaultEnvironmentId);
                    storageDTO.setPluginId(failedDatasource.getPluginId());
                    return datasourceService
                            .testDatasource(storageDTO, defaultEnvironmentId)
                            .thenReturn(failedDatasource);
                })
                .flatMap(retestedDatasource -> {
                    MultiValueMap<String, String> params = new LinkedMultiValueMap<>();
                    params.add(FieldName.workspaceId, workspaceId);
                    return datasourceService
                            .getAllWithStorages(params)
                            .collectList()
                            .flatMap(datasources -> {
                                for (Datasource ds : datasources) {
                                    if (ds.getName().equals("test-datasource-retest")) {
                                        return Mono.just(ds);
                                    }
                                }
                                return Mono.empty();
                            });
                });

        StepVerifier.create(datasourceMono)
                .assertNext(datasource -> {
                    assertThat(datasource).isNotNull();
                    DatasourceStorageDTO storageDTO =
                            datasource.getDatasourceStorages().get(defaultEnvironmentId);
                    assertThat(storageDTO.getTestStatus()).isEqualTo(DatasourceTestStatus.SUCCESS);
                    assertThat(storageDTO.getTestErrorMessage()).isNull();
                })
                .verifyComplete();
    }
}
